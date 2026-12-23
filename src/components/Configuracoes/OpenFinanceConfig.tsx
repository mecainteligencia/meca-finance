'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Landmark,
  RefreshCw,
  Check,
  X,
  Loader2,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Copy,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api-fetch';
import { useMembros } from '@/lib/membros';
import { confirmar } from '@/components/ui/confirmar';
import type { MetodoPagamento } from '@/types';
import type { PluggyPerfil } from '@/lib/pluggy';
import type { PluggyContaRow, PluggyItemRow, ResumoSyncGeral } from '@/lib/pluggy-sync';

interface PerfilResumo {
  clientId: string;
  temSecret: boolean;
  temWebhookSecret: boolean;
  viaEnv: boolean;
  webhookViaEnv: boolean;
}

interface ConfigResp {
  schemaDesatualizado: boolean;
  syncAuto: boolean;
  principal: PerfilResumo;
  secundario: PerfilResumo;
  itens: PluggyItemRow[];
  contas: PluggyContaRow[];
}

function formatarQuando(iso: string | null): string {
  if (!iso) return 'Nunca sincronizado';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusBadge(status: string | null): { label: string; classe: string; alerta: boolean } {
  if (!status) {
    return { label: 'Aguardando sync', classe: 'bg-zinc-200/70 dark:bg-white/10 text-zinc-600 dark:text-zinc-300', alerta: false };
  }
  if (status === 'UPDATED') {
    return { label: 'Conectado', classe: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', alerta: false };
  }
  if (status === 'UPDATING') {
    return { label: 'Atualizando', classe: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', alerta: false };
  }
  return {
    label: status === 'LOGIN_ERROR' ? 'Renovar no Meu Pluggy' : status,
    classe: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    alerta: true,
  };
}

export default function OpenFinanceConfig() {
  const membros = useMembros();
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState('');
  const [cfg, setCfg] = useState<ConfigResp | null>(null);
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);

  // Guia passo a passo
  const [guiaAberto, setGuiaAberto] = useState(false);

  // Credenciais
  const [perfilAba, setPerfilAba] = useState<PluggyPerfil>('principal');
  const perfilAbaRef = useRef<PluggyPerfil>('principal');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [salvandoCred, setSalvandoCred] = useState(false);
  const [msgCred, setMsgCred] = useState<{ ok: boolean; texto: string } | null>(null);
  const [copiouWebhook, setCopiouWebhook] = useState(false);

  // Novo itemId
  const [novoItemId, setNovoItemId] = useState('');
  const [novoApelido, setNovoApelido] = useState('');
  const [novoPerfil, setNovoPerfil] = useState<PluggyPerfil>('principal');
  const [adicionandoItem, setAdicionandoItem] = useState(false);
  const [erroItem, setErroItem] = useState('');

  // Sincronização & edição
  const [sincronizando, setSincronizando] = useState(false);
  const [sincronizandoItemId, setSincronizandoItemId] = useState<string | null>(null);
  const [resultadoSync, setResultadoSync] = useState<ResumoSyncGeral | null>(null);
  const [erroSync, setErroSync] = useState('');
  const [salvandoContaId, setSalvandoContaId] = useState<string | null>(null);
  const [erroAcao, setErroAcao] = useState('');

  const carregar = useCallback(async (inicial = false) => {
    setErroCarga('');
    try {
      const [resCfg, { data: mets }] = await Promise.all([
        apiFetch('/api/pluggy/config'),
        supabase.from('metodos_pagamento').select('*').order('nome'),
      ]);
      const data = await resCfg.json();
      if (!resCfg.ok) throw new Error(data.error || 'Erro ao carregar');
      const resp = data as ConfigResp;
      setCfg(resp);
      setMetodos((mets ?? []) as MetodoPagamento[]);

      const p = resp[perfilAbaRef.current];
      setClientId(p.clientId);
      setClientSecret('');
      setWebhookSecret('');
      if (inicial && !resp.principal.clientId && resp.itens.length === 0) {
        setGuiaAberto(true);
      }
    } catch (err) {
      setErroCarga(err instanceof Error ? err.message : 'Erro ao carregar configuração');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar(true);
  }, [carregar]);

  function trocarPerfilAba(p: PluggyPerfil) {
    perfilAbaRef.current = p;
    setPerfilAba(p);
    setMsgCred(null);
    if (cfg) {
      setClientId(cfg[p].clientId);
      setClientSecret('');
      setWebhookSecret('');
    }
  }

  async function salvarETestar(testar: boolean) {
    setSalvandoCred(true);
    setMsgCred(null);
    try {
      const res = await apiFetch('/api/pluggy/config', {
        method: 'POST',
        body: JSON.stringify({
          perfil: perfilAba,
          clientId,
          ...(clientSecret ? { clientSecret } : {}),
          ...(webhookSecret ? { webhookSecret } : {}),
          testar,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        setMsgCred({ ok: false, texto: data.error || 'Não foi possível validar as credenciais.' });
      } else {
        setMsgCred({
          ok: true,
          texto: data.mensagem || 'Credenciais salvas com sucesso.',
        });
        setClientSecret('');
        setWebhookSecret('');
        await carregar();
      }
    } catch (err) {
      setMsgCred({ ok: false, texto: err instanceof Error ? err.message : 'Erro de rede' });
    } finally {
      setSalvandoCred(false);
    }
  }

  async function removerWebhookSecret() {
    setSalvandoCred(true);
    setMsgCred(null);
    try {
      const res = await apiFetch('/api/pluggy/config', {
        method: 'POST',
        body: JSON.stringify({ perfil: perfilAba, limparWebhookSecret: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível remover o segredo do webhook.');
      setWebhookSecret('');
      setMsgCred({ ok: true, texto: 'Webhook Signing Secret removido.' });
      await carregar();
    } catch (err) {
      setMsgCred({ ok: false, texto: err instanceof Error ? err.message : 'Erro ao remover segredo.' });
    } finally {
      setSalvandoCred(false);
    }
  }

  async function toggleSyncAuto() {
    if (!cfg) return;
    const anterior = cfg.syncAuto;
    const novo = !anterior;
    setCfg({ ...cfg, syncAuto: novo });
    setMsgCred(null);
    try {
      const res = await apiFetch('/api/pluggy/config', {
        method: 'POST',
        body: JSON.stringify({ perfil: 'principal', syncAuto: novo }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Erro ao atualizar sincronização automática.');
      }
    } catch (err) {
      setCfg(prev => prev ? { ...prev, syncAuto: anterior } : prev);
      setMsgCred({ ok: false, texto: err instanceof Error ? err.message : 'Erro ao salvar preferência.' });
    }
  }

  async function adicionarItem(e: React.FormEvent) {
    e.preventDefault();
    if (!novoItemId.trim()) return;
    setAdicionandoItem(true);
    setErroItem('');
    try {
      const res = await apiFetch('/api/pluggy/itens', {
        method: 'POST',
        body: JSON.stringify({
          pluggyItemId: novoItemId.trim(),
          apelido: novoApelido.trim(),
          perfil: novoPerfil,
          criadoPor: membros[0] || 'Usuário',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao adicionar banco');
      setNovoItemId('');
      setNovoApelido('');
      await carregar();
    } catch (err) {
      setErroItem(err instanceof Error ? err.message : 'Erro ao conectar banco');
    } finally {
      setAdicionandoItem(false);
    }
  }

  async function removerItem(item: PluggyItemRow) {
    const ok = await confirmar(
      'Os lançamentos já importados continuam no app. Apenas a sincronização automática deste banco será removida.',
      { titulo: `Remover "${item.apelido}"?`, rotulo: 'Remover', perigo: true },
    );
    if (!ok) return;
    setErroAcao('');
    try {
      const res = await apiFetch(`/api/pluggy/itens/${item.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Não foi possível remover o banco.');
      }
      await carregar();
    } catch (err) {
      setErroAcao(err instanceof Error ? err.message : 'Erro ao remover banco.');
    }
  }

  async function atualizarConta(contaId: string, patch: Record<string, unknown>) {
    setSalvandoContaId(contaId);
    setErroAcao('');
    try {
      const res = await apiFetch(`/api/pluggy/contas/${contaId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível salvar alteração da conta.');
      }
      setCfg(prev => prev ? {
        ...prev,
        contas: prev.contas.map(c => c.id === contaId ? data.conta : c),
      } : prev);
    } catch (err) {
      setErroAcao(err instanceof Error ? err.message : 'Erro ao salvar mapeamento da conta.');
    } finally {
      setSalvandoContaId(null);
    }
  }

  async function rodarSync(itemRowId?: string) {
    setErroSync('');
    setResultadoSync(null);
    if (itemRowId) setSincronizandoItemId(itemRowId);
    else setSincronizando(true);

    try {
      const res = await apiFetch('/api/pluggy/sync', {
        method: 'POST',
        body: JSON.stringify(itemRowId ? { itemRowId } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao sincronizar');
      setResultadoSync(data as ResumoSyncGeral);
      await carregar();
    } catch (err) {
      setErroSync(err instanceof Error ? err.message : 'Erro ao sincronizar');
    } finally {
      setSincronizando(false);
      setSincronizandoItemId(null);
    }
  }

  function copiarWebhookUrl() {
    const url = `${window.location.origin}/api/webhooks/pluggy`;
    navigator.clipboard.writeText(url);
    setCopiouWebhook(true);
    setTimeout(() => setCopiouWebhook(false), 2000);
  }

  if (carregando) {
    return (
      <div className="card p-8 flex items-center justify-center">
        <Loader2 size={20} className="animate-spin text-zinc-400" />
      </div>
    );
  }

  if (erroCarga || !cfg) {
    return (
      <div className="card p-6 text-sm text-rose-600 dark:text-rose-400">
        {erroCarga || 'Não foi possível carregar as configurações de Open Finance.'}
      </div>
    );
  }

  const perfilAtual = cfg[perfilAba];
  const temSecundario = !!cfg.secundario.clientId && cfg.secundario.temSecret;
  const contasMapeadas = cfg.contas.filter(c => c.ativo && c.metodo_pagamento_id).length;
  const webhookUrl = typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/pluggy` : '/api/webhooks/pluggy';

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="card p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/15 text-zinc-900 dark:text-primary flex items-center justify-center shrink-0">
              <Landmark size={18} />
            </div>
            <div>
              <h2 className="text-base font-display font-bold text-zinc-900 dark:text-white">
                Open Finance (Pluggy)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-[#888]">
                Importação automática e gratuita de contas e cartões usando sua conta pessoal do Meu Pluggy (somente leitura).
              </p>
            </div>
          </div>
          {contasMapeadas > 0 && (
            <button
              onClick={() => rodarSync()}
              disabled={sincronizando}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#131316] disabled:opacity-50 shrink-0"
              style={{ background: 'rgb(var(--cor-primaria))' }}
            >
              <RefreshCw size={14} className={sincronizando ? 'animate-spin' : ''} />
              {sincronizando ? 'Sincronizando...' : 'Sincronizar agora'}
            </button>
          )}
        </div>

        {cfg.schemaDesatualizado && (
          <div className="flex items-start gap-2 rounded-xl px-3.5 py-3 bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>
              Rode o <strong>schema.sql</strong> atualizado (versão 8) no SQL Editor do Supabase antes de cadastrar bancos.
            </span>
          </div>
        )}

        {resultadoSync && (
          <div className="rounded-xl px-3.5 py-3 bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
            <p className="font-semibold">
              Sincronização concluída: {resultadoSync.inseridas} {resultadoSync.inseridas === 1 ? 'novo lançamento' : 'novos lançamentos'}
              {resultadoSync.atualizadas > 0 ? ` · ${resultadoSync.atualizadas} atualizados` : ''}
              {resultadoSync.duplicadas > 0 ? ` · ${resultadoSync.duplicadas} já existentes` : ''}
              {resultadoSync.ignoradas > 0 ? ` · ${resultadoSync.ignoradas} ignorados (transferências/pendentes)` : ''}
            </p>
            {resultadoSync.erros.length > 0 && (
              <p className="text-amber-700 dark:text-amber-300">Avisos: {resultadoSync.erros.join(' | ')}</p>
            )}
          </div>
        )}

        {erroSync && (
          <div className="rounded-xl px-3.5 py-3 bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300">
            {erroSync}
          </div>
        )}

        {/* Guia passo a passo colapsável */}
        <div className="border border-zinc-200 dark:border-white/10 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setGuiaAberto(v => !v)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/5"
          >
            <span>Como configurar de graça no Meu Pluggy (passo a passo)</span>
            {guiaAberto ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {guiaAberto && (
            <ol className="px-4 pb-3.5 pt-1 text-xs text-zinc-600 dark:text-zinc-300 space-y-1.5 list-decimal list-inside border-t border-zinc-200 dark:border-white/5">
              <li>
                Crie sua conta pessoal gratuita em{' '}
                <a href="https://meu.pluggy.ai" target="_blank" rel="noopener noreferrer" className="underline text-zinc-900 dark:text-primary inline-flex items-center gap-0.5">
                  meu.pluggy.ai <ExternalLink size={11} />
                </a>{' '}
                e conecte seus bancos via Open Finance (até 5 bancos por CPF).
              </li>
              <li>
                Acesse{' '}
                <a href="https://dashboard.pluggy.ai" target="_blank" rel="noopener noreferrer" className="underline text-zinc-900 dark:text-primary inline-flex items-center gap-0.5">
                  dashboard.pluggy.ai <ExternalLink size={11} />
                </a>{' '}
                com o mesmo login, crie uma aplicação em <strong>Applications</strong> e copie o <strong>Client ID</strong> e <strong>Client Secret</strong> abaixo.
              </li>
              <li>
                Em <strong>Customization → Connectors → Personal → Direct Connectors</strong>, ative o conector <strong>MeuPluggy</strong>. <em>Dica: faça isso nos primeiros 15 dias da conta; depois o uso pessoal continua gratuito.</em>
              </li>
              <li>
                Abra <strong>Applications → sua app → Ir para Demo</strong>, conecte usando o conector <strong>MeuPluggy</strong> e copie o <strong>Item ID</strong> de cada banco no menu <code>···</code> para colar na seção abaixo.
              </li>
            </ol>
          )}
        </div>
      </div>

      {/* Credenciais */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Credenciais da Pluggy</h3>
            <p className="text-xs text-zinc-500 dark:text-[#888]">
              Os segredos ficam protegidos por RLS no servidor (ou em variáveis de ambiente na Vercel) e nunca são lidos pelo navegador.
            </p>
          </div>
          <div className="flex gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-white/5 text-xs">
            <button
              type="button"
              onClick={() => trocarPerfilAba('principal')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                perfilAba === 'principal' ? 'bg-white dark:bg-[#232329] text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500'
              }`}
            >
              Titular 1
            </button>
            <button
              type="button"
              onClick={() => trocarPerfilAba('secundario')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                perfilAba === 'secundario' ? 'bg-white dark:bg-[#232329] text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500'
              }`}
            >
              Titular 2 (opcional)
            </button>
          </div>
        </div>

        {perfilAtual.viaEnv && (
          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
            <ShieldCheck size={14} />
            Credenciais deste titular estão definidas por variáveis de ambiente na Vercel (têm prioridade sobre o banco).
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">Client ID</label>
            <input
              type="text"
              value={clientId}
              onChange={e => setClientId(e.target.value)}
              disabled={perfilAtual.viaEnv}
              placeholder="UUID do dashboard da Pluggy"
              className="w-full px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-[#131316] border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              Client Secret {perfilAtual.temSecret && <span className="text-emerald-600 dark:text-emerald-400">(salvo)</span>}
            </label>
            <input
              type="password"
              value={clientSecret}
              onChange={e => setClientSecret(e.target.value)}
              disabled={perfilAtual.viaEnv}
              placeholder={perfilAtual.temSecret ? 'Deixe vazio para manter o atual' : 'Cole o Client Secret'}
              className="w-full px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-[#131316] border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white disabled:opacity-60"
            />
          </div>
        </div>

        {/* Webhook opcional */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Webhook Signing Secret (opcional){' '}
                {perfilAtual.temWebhookSecret && <span className="text-emerald-600 dark:text-emerald-400">(salvo)</span>}
              </label>
              {perfilAtual.temWebhookSecret && !perfilAtual.webhookViaEnv && (
                <button
                  type="button"
                  onClick={removerWebhookSecret}
                  disabled={salvandoCred}
                  className="text-[11px] text-rose-600 dark:text-rose-400 hover:underline disabled:opacity-50"
                >
                  Remover
                </button>
              )}
            </div>
            <input
              type="password"
              value={webhookSecret}
              onChange={e => setWebhookSecret(e.target.value)}
              disabled={perfilAtual.webhookViaEnv}
              placeholder={perfilAtual.temWebhookSecret ? 'Deixe vazio para manter' : 'whsec_...'}
              className="w-full px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-[#131316] border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              URL do Webhook (para colar na Pluggy)
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                readOnly
                value={webhookUrl}
                className="flex-1 px-3 py-2 rounded-xl text-xs bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300"
              />
              <button
                type="button"
                onClick={copiarWebhookUrl}
                className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 flex items-center gap-1"
              >
                {copiouWebhook ? <Check size={13} /> : <Copy size={13} />}
                {copiouWebhook ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cfg.syncAuto}
              onChange={toggleSyncAuto}
              className="rounded border-zinc-300 dark:border-white/20 accent-primary"
            />
            Sincronizar automaticamente 2x por dia (08h e 20h)
          </label>

          {(!perfilAtual.viaEnv || !perfilAtual.webhookViaEnv) && (
            <button
              type="button"
              onClick={() => salvarETestar(true)}
              disabled={salvandoCred}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-[#131316] disabled:opacity-50"
              style={{ background: 'rgb(var(--cor-primaria))' }}
            >
              {salvandoCred ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              Salvar e testar conexão
            </button>
          )}
        </div>

        {msgCred && (
          <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${
            msgCred.ok
              ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300'
          }`}>
            {msgCred.ok ? <Check size={14} /> : <X size={14} />}
            <span>{msgCred.texto}</span>
          </div>
        )}
      </div>

      {/* Bancos conectados (itemIds) */}
      <div className="card p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Bancos conectados (Item IDs)</h3>
          <p className="text-xs text-zinc-500 dark:text-[#888]">
            Cole o Item ID de cada banco vinculado no Meu Pluggy e escolha em qual conta/cartão do app os lançamentos devem entrar.
          </p>
        </div>

        <form onSubmit={adicionarItem} className="grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-2">
          <input
            type="text"
            value={novoItemId}
            onChange={e => setNovoItemId(e.target.value)}
            placeholder="Cole o Item ID (ex.: 9c3a7b2e-...)"
            disabled={cfg.schemaDesatualizado}
            className="px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-[#131316] border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white"
          />
          <input
            type="text"
            value={novoApelido}
            onChange={e => setNovoApelido(e.target.value)}
            placeholder="Apelido (opcional)"
            disabled={cfg.schemaDesatualizado}
            className="px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-[#131316] border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={adicionandoItem || !novoItemId.trim() || cfg.schemaDesatualizado}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-[#131316] disabled:opacity-50"
            style={{ background: 'rgb(var(--cor-primaria))' }}
          >
            {adicionandoItem ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            Adicionar banco
          </button>
          {temSecundario && (
            <div className="sm:col-span-3 flex items-center gap-2 text-xs text-zinc-500">
              <span>Credencial deste banco:</span>
              <select
                value={novoPerfil}
                onChange={e => setNovoPerfil(e.target.value as PluggyPerfil)}
                className="px-2 py-1 rounded-lg bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200"
              >
                <option value="principal">Titular 1</option>
                <option value="secundario">Titular 2</option>
              </select>
            </div>
          )}
        </form>

        {erroItem && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{erroItem}</p>
        )}
        {erroAcao && (
          <div className="rounded-xl px-3 py-2 bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300">
            {erroAcao}
          </div>
        )}

        {cfg.itens.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-[#777] py-4 text-center border border-dashed border-zinc-200 dark:border-white/10 rounded-xl">
            Nenhum banco vinculado ainda. Salve suas credenciais acima e cole seu primeiro Item ID.
          </p>
        ) : (
          <div className="space-y-4">
            {cfg.itens.map(item => {
              const badge = statusBadge(item.status);
              const contasItem = cfg.contas.filter(c => c.item_id === item.id);
              const syncingThis = sincronizandoItemId === item.id;

              return (
                <div key={item.id} className="border border-zinc-200 dark:border-white/10 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-zinc-900 dark:text-white">{item.apelido}</span>
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${badge.classe}`}>
                          {badge.label}
                        </span>
                        {item.perfil === 'secundario' && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-white/5 text-zinc-500">
                            Titular 2
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-[#777] mt-0.5">
                        Último sync: {formatarQuando(item.ultima_sincronizacao)} · ID: <code className="opacity-80">{item.pluggy_item_id.slice(0, 8)}…</code>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => rodarSync(item.id)}
                        disabled={syncingThis || sincronizando}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 disabled:opacity-50"
                      >
                        <RefreshCw size={12} className={syncingThis ? 'animate-spin' : ''} />
                        Sincronizar
                      </button>
                      <button
                        type="button"
                        onClick={() => removerItem(item)}
                        aria-label={`Remover ${item.apelido}`}
                        className="p-1.5 rounded-xl text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {item.ultimo_erro && (
                    <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                      {item.ultimo_erro}
                    </div>
                  )}

                  {/* Contas descobertas neste item */}
                  {contasItem.length === 0 ? (
                    <p className="text-xs text-zinc-500">Nenhuma conta corrente ou cartão encontrado neste Item ID.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {contasItem.map(conta => {
                        const salvando = salvandoContaId === conta.id;
                        const tipoLabel = conta.pluggy_type === 'CREDIT' ? 'Cartão' : 'Conta';
                        const metodoSel = metodos.find(m => m.id === conta.metodo_pagamento_id);
                        const tipoIncompativel = metodoSel && (
                          (conta.pluggy_type === 'CREDIT' && metodoSel.tipo !== 'cartao_credito') ||
                          (conta.pluggy_type === 'BANK' && metodoSel.tipo !== 'a_vista')
                        );
                        return (
                          <div
                            key={conta.id}
                            className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/80 dark:border-white/5 p-3 space-y-2"
                          >
                            <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1.2fr_140px_145px] gap-2.5 items-center">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-white/10 text-zinc-600 dark:text-zinc-300">
                                    {tipoLabel}
                                  </span>
                                  <span className="text-xs font-medium text-zinc-900 dark:text-white truncate">
                                    {conta.pluggy_nome}
                                  </span>
                                  {salvando && <Loader2 size={11} className="animate-spin text-zinc-400 shrink-0" />}
                                </div>
                                {conta.cursor_data && (
                                  <p className="text-[11px] text-zinc-500 mt-0.5">Sincronizado até {conta.cursor_data}</p>
                                )}
                              </div>

                              <div>
                                <label className="block text-[10px] text-zinc-500 mb-0.5">Gravar em</label>
                                <select
                                  value={conta.metodo_pagamento_id ?? ''}
                                  onChange={e => atualizarConta(conta.id, { metodo_pagamento_id: e.target.value || null })}
                                  className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#131316] border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white"
                                >
                                  <option value="">— Ignorar esta conta —</option>
                                  {metodos.map(m => (
                                    <option key={m.id} value={m.id}>
                                      {m.nome} ({m.tipo === 'cartao_credito' ? 'Cartão' : 'À vista'})
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="block text-[10px] text-zinc-500 mb-0.5">Quem lançou</label>
                                <select
                                  value={conta.criado_por}
                                  onChange={e => atualizarConta(conta.id, { criado_por: e.target.value })}
                                  className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#131316] border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white"
                                >
                                  {membros.map(m => (
                                    <option key={m} value={m}>{m}</option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="block text-[10px] text-zinc-500 mb-0.5">Importar desde</label>
                                <input
                                  type="date"
                                  value={conta.sincronizar_desde}
                                  onChange={e => e.target.value && atualizarConta(conta.id, { sincronizar_desde: e.target.value })}
                                  className="w-full px-2 py-1.5 rounded-lg text-xs bg-white dark:bg-[#131316] border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white"
                                />
                              </div>
                            </div>
                            {tipoIncompativel && (
                              <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                                <AlertTriangle size={12} className="shrink-0" />
                                Atenção: esta conta é do tipo <strong>{tipoLabel}</strong>, mas está vinculada a um método do tipo{' '}
                                <strong>{metodoSel.tipo === 'cartao_credito' ? 'Cartão' : 'À vista'}</strong>.
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
