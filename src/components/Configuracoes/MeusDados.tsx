'use client';

import { useState } from 'react';
import { FileSpreadsheet, DatabaseBackup, Loader2, AlertTriangle } from 'lucide-react';
import { supabase, buscarTudo } from '@/lib/supabase';
import { hojeISO } from '@/lib/dateUtils';
import { VERSAO_APP, SCHEMA_VERSAO } from '@/lib/versao';

// Tabelas do backup, com a coluna que dá ordem estável à paginação.
// push_subscriptions fica de fora: são endereços de aparelho, inúteis em outra instalação.
const TABELAS: [string, string][] = [
  ['metodos_pagamento', 'id'], ['categorias', 'id'], ['origens_receita', 'id'],
  ['regras_categorizacao', 'id'], ['receitas_recorrentes', 'id'], ['contas_agendadas', 'id'],
  ['pagamentos_mensais', 'id'], ['transacoes', 'id'], ['importacoes', 'id'],
  ['configuracoes', 'chave'], ['notificacoes_enviadas', 'id'], ['transferencia_termos', 'id'],
  ['compras_produtos', 'id'], ['compras', 'id'], ['compras_itens', 'id'],
  ['compras_listas', 'id'], ['compras_lista_itens', 'lista_id,produto_id'], ['compras_apelidos', 'id'],
  ['objetivos', 'id'], ['objetivos_aportes', 'id'],
];

// Segredos não vão para um arquivo que pode ser copiado e enviado por aí.
const CHAVES_SECRETAS = ['ai_api_key', 'vapid_private_key', 'cron_secret', 'calendario_token'];


function baixar(conteudo: string, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  a.click();
  URL.revokeObjectURL(url);
}

/** Célula de CSV no formato do Excel brasileiro (separador ;). */
function celula(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const dataBR = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

interface LinhaTransacao {
  data_transacao: string;
  data_fatura: string | null;
  descricao: string;
  valor: number;
  parcela_num: number | null;
  parcela_total: number | null;
  criado_por: string | null;
  categorias: { nome: string } | null;
  metodos_pagamento: { nome: string } | null;
  origens_receita: { nome: string } | null;
}

export default function MeusDados() {
  const [ocupado, setOcupado] = useState<'planilha' | 'backup' | null>(null);
  const [erro, setErro] = useState('');

  async function baixarPlanilha() {
    setErro('');
    setOcupado('planilha');
    try {
      const { data, error } = await buscarTudo<LinhaTransacao>((de, ate) => supabase
        .from('transacoes')
        .select('data_transacao, data_fatura, descricao, valor, parcela_num, parcela_total, criado_por, categorias(nome), metodos_pagamento(nome), origens_receita(nome)')
        .order('data_transacao', { ascending: false })
        .order('id')
        .range(de, ate) as unknown as PromiseLike<{ data: LinhaTransacao[] | null; error: unknown }>);
      if (error || !data) throw error;

      const cabecalho = ['Data', 'Fatura', 'Descrição', 'Tipo', 'Valor (R$)', 'Categoria', 'Conta ou cartão', 'Parcela', 'Origem da receita', 'Lançado por'];
      const linhas = data.map(t => [
        dataBR(t.data_transacao),
        dataBR(t.data_fatura),
        t.descricao,
        t.valor < 0 ? 'Despesa' : 'Receita',
        Math.abs(t.valor).toFixed(2).replace('.', ','),
        t.categorias?.nome ?? '',
        t.metodos_pagamento?.nome ?? '',
        t.parcela_num && t.parcela_total ? `${t.parcela_num}/${t.parcela_total}` : '',
        t.origens_receita?.nome ?? '',
        t.criado_por ?? '',
      ]);
      // BOM: sem ele o Excel abre os acentos quebrados.
      const csv = '﻿' + [cabecalho, ...linhas].map(l => l.map(celula).join(';')).join('\r\n');
      baixar(csv, `financeiro-transacoes-${hojeISO()}.csv`, 'text/csv;charset=utf-8');
    } catch {
      setErro('Não foi possível gerar a planilha. Tente de novo.');
    } finally {
      setOcupado(null);
    }
  }

  async function baixarBackup() {
    setErro('');
    setOcupado('backup');
    try {
      const tabelas: Record<string, unknown[]> = {};
      for (const [nome, ordem] of TABELAS) {
        const { data, error } = await buscarTudo<Record<string, unknown>>((de, ate) =>
          ordem.split(',').reduce((q, col) => q.order(col), supabase.from(nome).select('*')).range(de, ate));
        if (error || !data) throw error;
        tabelas[nome] = nome === 'configuracoes'
          ? data.filter(l => !CHAVES_SECRETAS.includes(l.chave as string))
          : data;
      }
      const backup = {
        app: 'financeiro',
        versao_app: VERSAO_APP,
        schema_versao: SCHEMA_VERSAO,
        exportado_em: new Date().toISOString(),
        tabelas,
      };
      baixar(JSON.stringify(backup, null, 1), `financeiro-backup-${hojeISO()}.json`, 'application/json');
    } catch {
      setErro('Não foi possível gerar o backup. Tente de novo.');
    } finally {
      setOcupado(null);
    }
  }

  const botao = 'inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-[#131316] transition-colors hover:brightness-95 disabled:opacity-60';

  return (
    <div className="space-y-5">
      <div className="card p-5 lg:p-6 border border-zinc-200 dark:border-white/5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">Planilha das transações</h2>
            <p className="text-sm text-zinc-600 dark:text-[#B8B8B8] mt-0.5">
              Todas as transações, com categoria, conta e parcela. Abre no Excel e no Google Planilhas.
            </p>
          </div>
        </div>
        <button onClick={baixarPlanilha} disabled={ocupado !== null} className={`mt-5 ${botao}`}>
          {ocupado === 'planilha' ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />}
          Baixar planilha
        </button>
      </div>

      <div className="card p-5 lg:p-6 border border-zinc-200 dark:border-white/5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15">
            <DatabaseBackup className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">Backup completo</h2>
            <p className="text-sm text-zinc-600 dark:text-[#B8B8B8] mt-0.5">
              Tudo o que o app guarda: transações, contas, categorias, orçamentos, compras e configurações.
              Guarde em um lugar seguro. Chaves de IA e de notificação ficam de fora.
            </p>
          </div>
        </div>
        <button onClick={baixarBackup} disabled={ocupado !== null} className={`mt-5 ${botao}`}>
          {ocupado === 'backup' ? <Loader2 size={16} className="animate-spin" /> : <DatabaseBackup size={16} />}
          Baixar backup
        </button>
      </div>

      {erro && (
        <p className="flex items-start gap-2 text-sm text-rose-700 dark:text-rose-300">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {erro}
        </p>
      )}
    </div>
  );
}
