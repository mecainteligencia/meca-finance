'use client';

import { apiFetch } from './api-fetch';
import { supabase } from './supabase';
import { gerarParVapid, gerarSegredo } from './vapid';

/**
 * Chave pública VAPID: variável de ambiente se existir, senão a que foi gerada
 * em Configurações > Notificações. A variável é lida no build; a do banco é
 * buscada na hora, para não exigir republicar o site depois de gerar as chaves.
 */
async function getChavePublica(): Promise<string> {
  const doAmbiente = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (doAmbiente) return doAmbiente;

  const { data } = await supabase
    .from('configuracoes')
    .select('valor')
    .eq('chave', 'vapid_public_key')
    .maybeSingle();
  return data?.valor ?? '';
}

export type EstadoPush =
  | 'sem-suporte'    // navegador não suporta push
  | 'sem-permissao'  // permissão ainda não concedida (default)
  | 'bloqueado'      // permissão negada no aparelho
  | 'ativo'          // inscrito e recebendo
  | 'inativo';       // inscrito mas silenciado neste aparelho

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function suportado(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register('/sw.js');
}

async function getSubscription(): Promise<PushSubscription | null> {
  if (!suportado()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

/** Estado atual das notificações neste dispositivo. */
export async function getEstadoNotificacoes(): Promise<EstadoPush> {
  if (!suportado()) return 'sem-suporte';
  if (Notification.permission === 'denied') return 'bloqueado';
  if (Notification.permission === 'default') return 'sem-permissao';

  const sub = await getSubscription();
  if (!sub) return 'sem-permissao';

  // Confirma o estado ativo/inativo desta assinatura no servidor.
  const res = await apiFetch('/api/notifications/subscribe', {
    method: 'POST',
    body: JSON.stringify({ action: 'status', endpoint: sub.endpoint }),
  });
  if (res.ok) {
    const { ativo } = await res.json();
    return ativo === false ? 'inativo' : 'ativo';
  }
  return 'ativo';
}

/**
 * Gera as chaves de notificação se ainda não existirem. Diferente do botão
 * "gerar chaves" de Configurações, nunca troca chaves existentes: trocar
 * desligaria os aparelhos já inscritos.
 */
export async function garantirChavesPush(): Promise<void> {
  if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return;
  const { data } = await supabase
    .from('configuracoes')
    .select('chave, valor')
    .in('chave', ['vapid_public_key', 'cron_secret']);
  const cfg = Object.fromEntries((data ?? []).map(r => [r.chave, r.valor]));
  if (cfg.vapid_public_key) return;

  const par = await gerarParVapid();
  const agora = new Date().toISOString();
  const linhas = [
    { chave: 'vapid_public_key', valor: par.publicKey, updated_at: agora },
    { chave: 'vapid_private_key', valor: par.privateKey, updated_at: agora },
  ];
  // O schema.sql já cria um segredo; só gera se faltar (instalação antiga).
  if (!cfg.cron_secret) linhas.push({ chave: 'cron_secret', valor: gerarSegredo(), updated_at: agora });
  const { error } = await supabase.from('configuracoes').upsert(linhas, { onConflict: 'chave' });
  if (error) throw error;
}

/** Pede permissão, inscreve o dispositivo e registra no servidor. */
export async function subscribeDevice(): Promise<EstadoPush> {
  if (!suportado()) return 'sem-suporte';

  const chavePublica = await getChavePublica();
  if (!chavePublica) {
    throw new Error('Chaves de notificação ainda não foram geradas. Use o botão em Configurações > Notificações.');
  }

  const permissao = await Notification.requestPermission();
  if (permissao === 'denied') return 'bloqueado';
  if (permissao !== 'granted') return 'sem-permissao';

  const reg = await getRegistration();
  // Não deixa o botão travar caso o service worker não ative (falha de install, etc.).
  await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, rej) => setTimeout(() => rej(new Error('Service worker demorou para ativar.')), 10000)),
  ]);

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(chavePublica) as BufferSource,
    });
  }

  const json = sub.toJSON();
  const res = await apiFetch('/api/notifications/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      action: 'subscribe',
      subscription: { endpoint: sub.endpoint, keys: json.keys },
      user_agent: navigator.userAgent,
    }),
  });
  if (!res.ok) throw new Error('Falha ao registrar a assinatura');
  return 'ativo';
}

/** Silencia (false) ou reativa (true) as notificações neste dispositivo. */
export async function setDeviceAtivo(ativo: boolean): Promise<EstadoPush> {
  const sub = await getSubscription();
  if (!sub) return 'sem-permissao';

  const res = await apiFetch('/api/notifications/subscribe', {
    method: 'POST',
    body: JSON.stringify({ action: 'set-ativo', endpoint: sub.endpoint, ativo }),
  });
  if (!res.ok) throw new Error('Falha ao atualizar a preferência');
  return ativo ? 'ativo' : 'inativo';
}
