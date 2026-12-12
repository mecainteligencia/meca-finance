import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase, buscarTudo } from './supabase';
import { calcularDataFatura, dataFaturaDe, hojeISO, isoData } from './dateUtils';
import { processarLinhas, parseData, type LinhaCsvCrua } from './csvImport';
import type { PropostaTransacao, MetodoPagamento, Categoria, ItemLote } from '@/types';
import type { ImageTransactionResult } from '@/app/api/read-image/route';

/** Casa um nome (vindo da IA) com um item da lista, por igualdade ou correspondência parcial. */
function acharIdPorNome(lista: { id: string; nome: string }[], nome: string | null): string | null {
  if (!nome) return null;
  const alvo = nome.trim().toLowerCase();
  if (!alvo) return null;
  const exato = lista.find(l => l.nome.toLowerCase() === alvo);
  if (exato) return exato.id;
  const parcial = lista.find(l => l.nome.toLowerCase().includes(alvo) || alvo.includes(l.nome.toLowerCase()));
  return parcial?.id ?? null;
}

/** Converte o resultado da leitura de imagem numa proposta editável, resolvendo nomes -> IDs. */
export function montarPropostaImagem(
  r: ImageTransactionResult,
  categorias: Categoria[],
  metodos: MetodoPagamento[],
): PropostaTransacao {
  const ehDespesa = r.tipo !== 'receita';
  const categoria_id = ehDespesa ? acharIdPorNome(categorias, r.categoria_sugerida) : null;
  const metodo_pagamento_id = ehDespesa ? acharIdPorNome(metodos, r.metodo_sugerido) : null;

  const camposFaltando: string[] = ['criado_por'];
  if (ehDespesa) {
    if (!categoria_id) camposFaltando.push('categoria_id');
    if (!metodo_pagamento_id) camposFaltando.push('metodo_pagamento_id');
  } else {
    camposFaltando.push('origem_receita_id');
  }

  return {
    tipo: ehDespesa ? 'despesa' : 'receita',
    descricao: (r.descricao ?? '').trim() || 'Transação',
    valor: Math.abs(Number(r.valor) || 0),
    data: r.data || hojeISO(),
    categoria_id,
    metodo_pagamento_id,
    origem_receita_id: null,
    criado_por: null,
    parcelas: 1,
    camposFaltando,
    confianca: r.confianca,
  };
}

/** Soma n meses a uma data ISO (YYYY-MM-DD), preservando o dia. */
function addMonthsISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const data = new Date(y, m - 1 + n, d);
  return isoData(data);
}


/**
 * Grava uma transação a partir de uma proposta confirmada no chat.
 * Reaproveita o mesmo shape e a lógica de parcelamento do TransactionForm (FR-005).
 */
export async function inserirTransacao(
  p: PropostaTransacao,
  metodos: MetodoPagamento[],
  db: SupabaseClient = supabase, // o conector (/api/mcp) grava com o token de quem autorizou
  origem?: string,               // marca quem lançou: o conector só pode desfazer o que marcou como seu
): Promise<{ ok: boolean; erro?: string }> {
  const ehDespesa = p.tipo === 'despesa';
  const valorFinal = ehDespesa ? -Math.abs(p.valor) : Math.abs(p.valor);
  const metodo = metodos.find(m => m.id === p.metodo_pagamento_id);
  const ehCartao = metodo?.tipo === 'cartao_credito';
  const faturaBase = dataFaturaDe(p.data, metodo, p.mes_fatura);
  const numParcelas = ehDespesa && ehCartao ? Math.max(1, Math.min(p.parcelas || 1, 60)) : 1;

  const baseFields = {
    data_transacao: p.data,
    categoria_id: ehDespesa ? p.categoria_id : null,
    // Receita também tem conta: é o banco onde o dinheiro caiu.
    metodo_pagamento_id: p.metodo_pagamento_id,
    criado_por: p.criado_por,
    origem_receita_id: !ehDespesa ? p.origem_receita_id : null,
    ...(origem ? { origem_importacao: origem } : {}),
  };

  let registros;
  if (numParcelas > 1) {
    const grupo = crypto.randomUUID();
    const valorParcela = Math.round((valorFinal / numParcelas) * 100) / 100;
    let acumulado = 0;
    registros = Array.from({ length: numParcelas }, (_, i) => {
      const ultima = i === numParcelas - 1;
      const valorEsta = ultima ? Math.round((valorFinal - acumulado) * 100) / 100 : valorParcela;
      acumulado = Math.round((acumulado + valorEsta) * 100) / 100;
      return {
        ...baseFields,
        descricao: `${p.descricao.trim()} (${i + 1}/${numParcelas})`,
        valor: valorEsta,
        data_fatura: addMonthsISO(faturaBase, i),
        parcela_num: i + 1,
        parcela_total: numParcelas,
        grupo_parcela: grupo,
      };
    });
  } else {
    registros = [{
      ...baseFields,
      descricao: p.descricao.trim(),
      valor: valorFinal,
      data_fatura: faturaBase,
      parcela_num: null as number | null,
      parcela_total: null as number | null,
      grupo_parcela: null as string | null,
    }];
  }

  const { error } = await db.from('transacoes').insert(registros);
  if (error) return { ok: false, erro: 'Erro ao salvar a transação.' };
  return { ok: true };
}

/**
 * Grava um lote de lançamentos de extrato. Reaproveita o hash/dedup do importador
 * (processarLinhas → fingerprint#ordinal) para não duplicar o que já existe (FR-010),
 * e espelha o shape de gravação do ImportWizard. Idempotente: reenviar o mesmo
 * extrato resulta em 0 inseridos (SC-004).
 */
export async function inserirLote(
  itens: ItemLote[],
  metodoId: string,
  criadoPor: string,
  metodos: MetodoPagamento[],
): Promise<{ ok: boolean; inseridos: number; ignorados: number; erro?: string }> {
  const ativos = itens.filter(i => !i.removido);
  if (ativos.length === 0) return { ok: true, inseridos: 0, ignorados: 0 };

  // 1) hashes já existentes no banco (anti-duplicata). O fingerprint é
  // `data|valor|descrição|conta`, então só a MESMA conta no MESMO período pode colidir.
  // Buscar só essa fatia evita o teto de 1000 linhas do PostgREST (igual ao ImportWizard).
  const datas = ativos.map(it => parseData(it.data)).filter((d): d is string => !!d).sort();
  const { data: existentes } = await buscarTudo<{ hash_importacao: string }>((de, ate) => {
    let q = supabase
      .from('transacoes')
      .select('hash_importacao')
      .eq('metodo_pagamento_id', metodoId)
      .not('hash_importacao', 'is', null);
    if (datas.length) q = q.gte('data_transacao', datas[0]).lte('data_transacao', datas[datas.length - 1]);
    return q.order('id').range(de, ate);
  });
  const hashSet = new Set((existentes ?? []).map(r => r.hash_importacao as string));

  // 2) reusa processarLinhas: monta linhas cruas com sinal no valor e mapeamento direto
  const linhasCsv: LinhaCsvCrua[] = ativos.map(it => ({
    data: it.data,
    descricao: it.descricao,
    valor: `${it.tipo === 'despesa' ? '-' : ''}${it.valor}`,
  }));
  const { resultado } = processarLinhas(
    linhasCsv,
    { data: 'data', descricao: 'descricao', valor: 'valor' },
    metodoId,
    hashSet,
  );

  const aInserir = resultado.filter(l => !l.duplicada);
  const ignorados = resultado.length - aInserir.length;
  if (aInserir.length === 0) return { ok: true, inseridos: 0, ignorados };

  const metodo = metodos.find(m => m.id === metodoId);
  function resolverDataFatura(dataTransacao: string): string {
    if (metodo?.tipo === 'cartao_credito' && metodo.dia_fechamento) {
      const [y, mo, d] = dataTransacao.split('-').map(Number);
      return isoData(calcularDataFatura(new Date(y, mo - 1, d), metodo.dia_fechamento));
    }
    return dataTransacao;
  }

  const registros = aInserir.map(l => {
    const hash = (l.parcelaNum && l.parcelaTotal)
      ? `${l.fingerprint}|${l.parcelaNum}/${l.parcelaTotal}#${l.ordinal}`
      : l.hash;
    return {
      descricao: l.descricao,
      valor: l.valor,
      data_transacao: l.dataTransacao,
      data_fatura: resolverDataFatura(l.dataTransacao),
      categoria_id: null as string | null,
      origem_receita_id: null as string | null,
      metodo_pagamento_id: metodoId,
      criado_por: criadoPor,
      hash_importacao: hash,
      origem_importacao: 'chat',
      parcela_num: l.parcelaNum ?? null,
      parcela_total: l.parcelaTotal ?? null,
      grupo_parcela: (l.parcelaNum && l.parcelaTotal) ? l.fingerprint : null,
    };
  });

  const { error } = await supabase.from('transacoes').insert(registros);
  if (error) return { ok: false, inseridos: 0, ignorados, erro: 'Erro ao salvar os lançamentos.' };
  return { ok: true, inseridos: registros.length, ignorados };
}
