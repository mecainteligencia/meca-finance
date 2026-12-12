import { dataPlausivel } from './dateUtils';
import type { NfceItem, NfceParseResult } from '@/types';

const CONFIANCAS: NfceItem['confianca'][] = ['alta', 'media', 'baixa'];

/**
 * Confere a leitura da nota pela IA antes de chegar na tela. Um produto sugerido com
 * id inventado fazia a compra falhar ao gravar; item sem valor não é item; data
 * inválida vira vazia e a tela usa hoje.
 */
export function limparNota(r: NfceParseResult, produtos: { id: string }[]): NfceParseResult {
  const ids = new Set(produtos.map(p => p.id));
  return {
    data: dataPlausivel(r.data, 3650, 1) ? r.data : '',
    chave_nfe: typeof r.chave_nfe === 'string' ? r.chave_nfe : null,
    total: Number(r.total) > 0 ? Number(r.total) : null,
    itens: (Array.isArray(r.itens) ? r.itens : [])
      .filter(it => it && typeof it.nome_cupom === 'string' && Number(it.valor) > 0)
      .map(it => ({
        nome_cupom: it.nome_cupom,
        valor: Number(it.valor),
        quantidade: Number(it.quantidade) > 0 ? Number(it.quantidade) : null,
        produto_id_sugerido: it.produto_id_sugerido && ids.has(it.produto_id_sugerido) ? it.produto_id_sugerido : null,
        confianca: CONFIANCAS.includes(it.confianca) ? it.confianca : 'baixa',
      })),
  };
}
