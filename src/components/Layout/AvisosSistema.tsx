'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Database, Download, Landmark, Tags, X, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { hojeISO } from '@/lib/dateUtils';
import { getEstadoNotificacoes, subscribeDevice, garantirChavesPush } from '@/lib/push';
import { contarPendentes, descreverPendentes } from '@/lib/pendentes';
import { SCHEMA_VERSAO, VERSAO_APP, REPO_PUBLICO, LINK_ATUALIZAR, versaoMaisNova } from '@/lib/versao';

type Aviso = 'banco' | 'versao' | 'notificacoes' | 'pluggy' | 'categorias';

const DIA = 86_400_000;

/** Endereço de desenvolvimento ou de rede local: não serve para o agendamento do Supabase. */
function enderecoLocal(origem: string): boolean {
  return /^https?:\/\/(localhost|127\.|192\.168\.|10\.|\[)/.test(origem) || !origem.startsWith('https://');
}

/** Versão publicada no repositório modelo, consultada no máximo uma vez por dia. */
async function versaoRemota(): Promise<string | null> {
  try {
    const cache = JSON.parse(localStorage.getItem('versao-remota') ?? 'null');
    if (cache && Date.now() - cache.em < DIA) return cache.versao;
    const res = await fetch(`https://raw.githubusercontent.com/${REPO_PUBLICO}/main/package.json`, { cache: 'no-store' });
    if (!res.ok) return null;
    const { version } = await res.json();
    localStorage.setItem('versao-remota', JSON.stringify({ versao: version, em: Date.now() }));
    return version;
  } catch {
    return null; // sem internet ou GitHub fora: só não avisa
  }
}

// Uma vez por carga do app, mesmo que o layout remonte (ex.: ao sair do guia de boas-vindas).
let verificacao: Promise<Aviso[]> | null = null;
const dispensadosNaSessao = new Set<Aviso>();
let pendentes = { gastos: 0, receitas: 0 };

async function verificar(): Promise<Aviso[]> {
  const avisos: Aviso[] = [];
  const { data, error } = await supabase
    .from('configuracoes')
    .select('chave, valor')
    .in('chave', ['schema_versao', 'app_url', 'instalado_em']);
  if (error) return avisos; // sem ler o banco não dá para afirmar nada
  const cfg = Object.fromEntries((data ?? []).map(r => [r.chave, r.valor as string | null]));

  if (Number(cfg.schema_versao ?? 0) < SCHEMA_VERSAO) avisos.push('banco');

  // O agendamento dos lembretes (schema.sql) chama este endereço às 9h e às 21h.
  // Gravado só se faltar: abrir o app por um endereço de teste não pode desviar os lembretes.
  const origem = window.location.origin;
  if (!cfg.app_url && !enderecoLocal(origem)) {
    await supabase.from('configuracoes').upsert(
      { chave: 'app_url', valor: origem, updated_at: new Date().toISOString() },
      { onConflict: 'chave' },
    );
  }

  const remota = await versaoRemota();
  if (remota && versaoMaisNova(remota, VERSAO_APP) && localStorage.getItem('aviso-versao-dispensado') !== remota) {
    avisos.push('versao');
  }

  // Primeira semana: insiste, um dia de cada vez, até este aparelho ativar os lembretes.
  const instalado = cfg.instalado_em ? Date.parse(cfg.instalado_em) : NaN;
  if (Date.now() - instalado < 7 * DIA && localStorage.getItem('aviso-notif-dispensado') !== hojeISO()) {
    if ((await getEstadoNotificacoes()) === 'sem-permissao') avisos.push('notificacoes');
  }

  // Consentimento Open Finance expirado ou vencendo em 15 dias (ignora se a tabela ainda não existir).
  const limite = new Date(Date.now() + 15 * DIA).toISOString().slice(0, 10);
  const { data: itensErro } = await supabase
    .from('pluggy_itens')
    .select('id')
    .eq('ativo', true)
    .or(`status.in.(LOGIN_ERROR,OUTDATED,WAITING_USER_INPUT),consentimento_expira_em.lt.${limite}`)
    .limit(1);
  if (itensErro && itensErro.length > 0) avisos.push('pluggy');

  // Lançamentos sem categoria/origem. Fora da própria lista de pendentes (ela já mostra
  // tudo) e no máximo uma vez por dia depois de dispensado.
  if (!window.location.search.includes('pendentes')
    && localStorage.getItem('aviso-categorias-dispensado') !== hojeISO()) {
    const p = await contarPendentes().catch(() => null);
    if (p && p.gastos + p.receitas > 0) {
      pendentes = p;
      avisos.push('categorias');
    }
  }

  return avisos;
}

export default function AvisosSistema() {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [ativando, setAtivando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    verificacao ??= verificar().catch(() => []);
    verificacao.then(a => setAvisos(a.filter(x => !dispensadosNaSessao.has(x))));
  }, []);

  function dispensar(aviso: Aviso) {
    dispensadosNaSessao.add(aviso);
    if (aviso === 'notificacoes') localStorage.setItem('aviso-notif-dispensado', hojeISO());
    if (aviso === 'categorias') localStorage.setItem('aviso-categorias-dispensado', hojeISO());
    if (aviso === 'versao') {
      const cache = JSON.parse(localStorage.getItem('versao-remota') ?? 'null');
      if (cache?.versao) localStorage.setItem('aviso-versao-dispensado', cache.versao);
    }
    setAvisos(a => a.filter(x => x !== aviso));
  }

  async function ativarNotificacoes() {
    setErro('');
    setAtivando(true);
    try {
      await garantirChavesPush();
      const estado = await subscribeDevice();
      if (estado === 'ativo') dispensar('notificacoes');
      else if (estado === 'bloqueado') setErro('As notificações estão bloqueadas neste aparelho. Libere nas configurações do navegador.');
      else if (estado === 'sem-suporte') setErro('Este navegador não recebe notificações. No iPhone, instale o app na tela de início primeiro.');
    } catch {
      setErro('Não foi possível ativar agora. Tente em Configurações > Notificações.');
    } finally {
      setAtivando(false);
    }
  }

  if (!avisos.length) return null;

  const linha = 'flex items-center gap-2 rounded-xl px-3 py-2 text-xs lg:text-sm border font-medium min-w-0';
  const fechar = (aviso: Aviso) => (
    <button onClick={() => dispensar(aviso)} aria-label="Dispensar" className="p-1 -m-1 shrink-0 opacity-60 hover:opacity-100">
      <X size={13} />
    </button>
  );

  return (
    // aviso-entra (globals.css): abre o espaço deslizando, sem empurrar a tela de uma vez.
    <div className="aviso-entra"><div>
    <div className="border-b border-zinc-200 dark:border-white/5 bg-zinc-50/90 dark:bg-[#0E0E10]/90 px-3 lg:px-8 py-2 lg:py-2.5 space-y-1.5">
      {avisos.includes('banco') && (
        <div className={`${linha} bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-300`}>
          <Database size={13} className="shrink-0" />
          <span className="flex-1 min-w-0">
            O banco de dados está desatualizado. Rode o <strong>schema.sql</strong> novo no SQL Editor do Supabase.{' '}
            <a href={LINK_ATUALIZAR} target="_blank" rel="noopener noreferrer" className="underline">Como fazer</a>
          </span>
          {fechar('banco')}
        </div>
      )}
      {avisos.includes('versao') && (
        <div className={`${linha} bg-primary/10 border-primary/20 text-primary`}>
          <Download size={13} className="shrink-0" />
          <span className="flex-1 min-w-0">
            Há uma versão nova do app.{' '}
            <a href={LINK_ATUALIZAR} target="_blank" rel="noopener noreferrer" className="underline">Como atualizar</a>
          </span>
          {fechar('versao')}
        </div>
      )}
      {avisos.includes('pluggy') && (
        <div className={`${linha} bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-300`}>
          <Landmark size={13} className="shrink-0" />
          <span className="flex-1 min-w-0">
            Um banco do Open Finance precisa renovar o consentimento no Meu Pluggy (venceu ou vence em até 15 dias).{' '}
            <Link href="/configuracoes?tab=open-finance" className="underline">Ver conexões</Link>
          </span>
          {fechar('pluggy')}
        </div>
      )}
      {avisos.includes('categorias') && (
        <div className={`${linha} bg-primary/10 border-primary/20 text-primary`}>
          <Tags size={13} className="shrink-0" />
          <span className="flex-1 min-w-0">
            Você tem {descreverPendentes(pendentes)}.{' '}
            {/* <a> e não <Link>: a lista de pendentes lê o endereço ao abrir o dashboard. */}
            <a href="/dashboard?pendentes=1" className="underline">Classificar</a>
          </span>
          {fechar('categorias')}
        </div>
      )}
      {avisos.includes('notificacoes') && (
        <div className={`${linha} bg-primary/10 border-primary/20 text-primary flex-wrap`}>
          <Bell size={13} className="shrink-0" />
          <span className="flex-1 min-w-0">Ative os lembretes para saber quando uma conta vai vencer.</span>
          <button
            onClick={ativarNotificacoes}
            disabled={ativando}
            className="flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1 text-[#131316] font-semibold shrink-0"
          >
            {ativando && <Loader2 size={12} className="animate-spin" />}
            Ativar
          </button>
          {fechar('notificacoes')}
          {erro && <p className="basis-full text-amber-700 dark:text-amber-300">{erro}</p>}
        </div>
      )}
    </div>
    </div></div>
  );
}
