'use client';

import { useState, useEffect, useCallback } from 'react';
import { Bell, Clock, Loader2, AlertTriangle, Ban, Smartphone, CalendarDays, Copy, Check, KeyRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { gerarParVapid, gerarSegredo } from '@/lib/vapid';
import {
  getEstadoNotificacoes,
  subscribeDevice,
  setDeviceAtivo,
  type EstadoPush,
} from '@/lib/push';

export default function NotificacoesConfig() {
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [horario, setHorario] = useState('09:00');
  const [ocupado, setOcupado] = useState(false);
  const [salvandoHorario, setSalvandoHorario] = useState(false);
  const [erro, setErro] = useState('');
  const [calToken, setCalToken] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [temChaves, setTemChaves] = useState<boolean | null>(null);
  const [gerando, setGerando] = useState(false);

  const carregar = useCallback(async () => {
    const [est, { data }] = await Promise.all([
      getEstadoNotificacoes(),
      supabase
        .from('configuracoes')
        .select('chave, valor')
        .in('chave', ['notif_horario', 'calendario_token', 'vapid_public_key']),
    ]);
    setEstado(est);
    const cfg = Object.fromEntries((data ?? []).map((r) => [r.chave, r.valor]));
    if (cfg.notif_horario) setHorario(cfg.notif_horario);
    setCalToken(cfg.calendario_token ?? null);
    // A variável de ambiente, quando existe, dispensa as chaves do banco.
    setTemChaves(!!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !!cfg.vapid_public_key);
  }, []);

  async function gerarChaves() {
    setErro('');
    setGerando(true);
    try {
      const par = await gerarParVapid();
      const now = new Date().toISOString();
      const { error } = await supabase.from('configuracoes').upsert(
        [
          { chave: 'vapid_public_key', valor: par.publicKey, updated_at: now },
          { chave: 'vapid_private_key', valor: par.privateKey, updated_at: now },
          { chave: 'cron_secret', valor: gerarSegredo(), updated_at: now },
        ],
        { onConflict: 'chave' },
      );
      if (error) throw error;
      setTemChaves(true);
    } catch {
      setErro('Não foi possível gerar as chaves. Tente novamente.');
    } finally {
      setGerando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function ativar() {
    setErro('');
    setOcupado(true);
    try {
      const novo = await subscribeDevice();
      setEstado(novo);
      if (novo === 'bloqueado') {
        setErro('A permissão de notificações está bloqueada. Libere nas configurações do navegador/aparelho e tente de novo.');
      }
    } catch {
      setErro('Não foi possível ativar as notificações neste aparelho.');
    } finally {
      setOcupado(false);
    }
  }

  async function alternar(ativo: boolean) {
    setErro('');
    setOcupado(true);
    try {
      setEstado(await setDeviceAtivo(ativo));
    } catch {
      setErro('Não foi possível atualizar a preferência.');
    } finally {
      setOcupado(false);
    }
  }

  async function salvarHorario(novo: string) {
    setHorario(novo);
    setSalvandoHorario(true);
    await supabase
      .from('configuracoes')
      .upsert({ chave: 'notif_horario', valor: novo, updated_at: new Date().toISOString() }, { onConflict: 'chave' });
    setSalvandoHorario(false);
  }

  async function gerarLinkCalendario() {
    const novo = crypto.randomUUID();
    await supabase
      .from('configuracoes')
      .upsert({ chave: 'calendario_token', valor: novo, updated_at: new Date().toISOString() }, { onConflict: 'chave' });
    setCalToken(novo);
  }

  async function copiarLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/api/calendario.ics?token=${calToken}`);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  const inscrito = estado === 'ativo' || estado === 'inativo';

  return (
    <div className="space-y-5">
      <div className="card p-5 lg:p-6 border border-zinc-200/60 dark:border-white/5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B5ED7A]/15">
            <Bell className="h-5 w-5 text-[#5a7d2a] dark:text-[#B5ED7A]" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">Lembretes de pagamento</h2>
            <p className="text-sm text-zinc-500 dark:text-[#B8B8B8] mt-0.5">
              Receba um aviso um dia antes e no dia do vencimento das contas a pagar.
            </p>
          </div>
        </div>

        {estado === null && (
          <div className="mt-5 flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 size={16} className="animate-spin" /> Carregando…
          </div>
        )}

        {estado === 'sem-suporte' && (
          <p className="mt-5 text-sm text-zinc-500 dark:text-zinc-400">
            Este navegador não suporta notificações push. No iPhone, adicione o app à Tela de Início (iOS 16.4+).
          </p>
        )}

        {estado === 'bloqueado' && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2.5 text-sm text-rose-600 dark:text-rose-300">
            <Ban size={16} className="mt-0.5 shrink-0" />
            <span>Notificações bloqueadas neste aparelho. Libere a permissão nas configurações do navegador/sistema e recarregue a página.</span>
          </div>
        )}

        {/* Primeiro uso: sem par de chaves não há como o navegador se inscrever.
            Gerado aqui mesmo, para não exigir terminal nem instalar nada. */}
        {estado !== null && estado !== 'sem-suporte' && temChaves === false && (
          <div className="mt-5 rounded-xl border border-zinc-200/60 dark:border-white/5 bg-zinc-50 dark:bg-white/[0.02] p-4">
            <div className="flex items-start gap-2.5">
              <KeyRound size={16} className="mt-0.5 shrink-0 text-zinc-400" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Gere as chaves de notificação
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-[#B8B8B8]">
                  Passo único, feito no seu navegador — a chave secreta não passa por nenhum
                  servidor externo. Depois disso o botão de ativar aparece.
                </p>
              </div>
            </div>
            <button
              onClick={gerarChaves}
              disabled={gerando}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#B5ED7A] px-4 py-2.5 text-sm font-semibold text-[#131316] transition-colors hover:brightness-95 disabled:opacity-60"
            >
              {gerando ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
              Gerar chaves
            </button>
          </div>
        )}

        {estado === 'sem-permissao' && temChaves && (
          <button
            onClick={ativar}
            disabled={ocupado}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#B5ED7A] px-4 py-2.5 text-sm font-semibold text-[#131316] transition-colors hover:brightness-95 disabled:opacity-60"
          >
            {ocupado ? <Loader2 size={16} className="animate-spin" /> : <Bell size={16} />}
            Ativar notificações neste aparelho
          </button>
        )}

        {inscrito && (
          <label className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-zinc-200/60 dark:border-white/5 px-4 py-3">
            <span className="flex items-center gap-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
              <Smartphone size={16} className="text-zinc-400" />
              Receber notificações neste aparelho
            </span>
            <input
              type="checkbox"
              checked={estado === 'ativo'}
              disabled={ocupado}
              onChange={(e) => alternar(e.target.checked)}
              className="h-5 w-5 accent-[#B5ED7A] cursor-pointer"
            />
          </label>
        )}

        {erro && (
          <p className="mt-4 flex items-start gap-2 text-sm text-rose-600 dark:text-rose-300">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {erro}
          </p>
        )}
      </div>

      {inscrito && (
        <div className="card p-5 lg:p-6 border border-zinc-200/60 dark:border-white/5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 dark:bg-white/5">
                <Clock className="h-5 w-5 text-zinc-500 dark:text-zinc-300" />
              </div>
              <div>
                <p className="font-medium text-zinc-900 dark:text-zinc-100 text-sm">Horário dos lembretes</p>
                <p className="text-xs text-zinc-500 dark:text-[#B8B8B8]">Vale para todos os aparelhos da conta.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {salvandoHorario && <Loader2 size={14} className="animate-spin text-zinc-400" />}
              <input
                type="time"
                value={horario}
                onChange={(e) => salvarHorario(e.target.value)}
                className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181B] px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>
        </div>
      )}

      <div className="card p-5 lg:p-6 border border-zinc-200/60 dark:border-white/5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B5ED7A]/15">
            <CalendarDays className="h-5 w-5 text-[#5a7d2a] dark:text-[#B5ED7A]" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">Contas no seu calendário</h2>
            <p className="text-sm text-zinc-500 dark:text-[#B8B8B8] mt-0.5">
              Assine este link no Google Agenda (Outros calendários → A partir do URL) ou no Calendário do iPhone
              para ver os vencimentos junto com seus compromissos.
            </p>
          </div>
        </div>

        {calToken ? (
          <>
            <div className="mt-5 flex items-center gap-2">
              <input
                readOnly
                value={`${typeof window !== 'undefined' ? window.location.origin : ''}/api/calendario.ics?token=${calToken}`}
                onFocus={(e) => e.target.select()}
                className="flex-1 min-w-0 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#18181B] px-3 py-2.5 text-xs font-mono text-zinc-600 dark:text-zinc-300"
              />
              <button
                onClick={copiarLink}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#B5ED7A] px-3.5 py-2.5 text-sm font-semibold text-[#131316] transition-colors hover:brightness-95"
              >
                {copiado ? <Check size={16} /> : <Copy size={16} />}
                {copiado ? 'Copiado' : 'Copiar'}
              </button>
            </div>
            <p className="mt-3 text-xs text-zinc-400 dark:text-zinc-500">
              Quem tiver o link vê suas contas. O Google atualiza o calendário no ritmo dele, o que pode levar
              algumas horas.{' '}
              <button onClick={gerarLinkCalendario} className="underline hover:text-zinc-600 dark:hover:text-zinc-300">
                Gerar um link novo
              </button>{' '}
              invalida o anterior.
            </p>
          </>
        ) : (
          <button
            onClick={gerarLinkCalendario}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#B5ED7A] px-4 py-2.5 text-sm font-semibold text-[#131316] transition-colors hover:brightness-95"
          >
            <CalendarDays size={16} />
            Gerar link do calendário
          </button>
        )}
      </div>
    </div>
  );
}
