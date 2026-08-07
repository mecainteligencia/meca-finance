import { supabase } from './supabase';
import type {
  ComprasProduto,
  CompraItemInput,
  NfceItem,
  UltimoValor,
  HistoricoMes,
} from '@/types';

/** Normaliza um nome para comparação (minúsculas, sem espaços nas pontas). */
export function normalizar(nome: string): string {
  return nome.trim().toLowerCase();
}

// ── Lista de produtos (US1) ──────────────────────────────────────────

/** Produtos ativos da lista, ordenados por nome. */
export async function listarProdutos(): Promise<ComprasProduto[]> {
  const { data } = await supabase
    .from('compras_produtos')
    .select('*')
    .eq('ativo', true)
    .order('nome');
  return (data ?? []) as ComprasProduto[];
}

/**
 * Cria um produto. Se já existir um ativo com o mesmo nome normalizado,
 * retorna o existente em vez de duplicar. Reativa um arquivado homônimo.
 */
export async function adicionarProduto(nome: string): Promise<ComprasProduto> {
  const limpo = nome.trim();
  if (!limpo) throw new Error('Informe o nome do produto.');

  const { data: existentes } = await supabase
    .from('compras_produtos')
    .select('*');
  const igual = (existentes ?? []).find(
    (p) => normalizar(p.nome) === normalizar(limpo)
  ) as ComprasProduto | undefined;

  if (igual) {
    if (!igual.ativo) {
      const { data } = await supabase
        .from('compras_produtos')
        .update({ ativo: true })
        .eq('id', igual.id)
        .select()
        .single();
      return data as ComprasProduto;
    }
    return igual;
  }

  const { data, error } = await supabase
    .from('compras_produtos')
    .insert({ nome: limpo })
    .select()
    .single();
  if (error) throw error;
  return data as ComprasProduto;
}

/** Marca/desmarca um produto (marcado = precisa comprar). */
export async function toggleComprar(id: string, precisa: boolean): Promise<void> {
  await supabase
    .from('compras_produtos')
    .update({ precisa_comprar: precisa })
    .eq('id', id);
}

/** Renomeia um produto. */
export async function renomearProduto(id: string, nome: string): Promise<void> {
  const limpo = nome.trim();
  if (!limpo) throw new Error('Informe o nome do produto.');
  await supabase.from('compras_produtos').update({ nome: limpo }).eq('id', id);
}

/** Remove o produto da lista ativa (arquiva); o histórico é preservado. */
export async function inativarProduto(id: string): Promise<void> {
  await supabase.from('compras_produtos').update({ ativo: false }).eq('id', id);
}

// ── Histórico e valores (US2) ────────────────────────────────────────

type ItemComData = {
  produto_id: string | null;
  valor: number;
  quantidade: number | null;
  compras: { data: string; created_at: string } | null;
};

/** Preço por unidade. Cupom sem quantidade conta como 1. */
const unitario = (it: { valor: number; quantidade: number | null }) =>
  it.valor / (it.quantidade && it.quantidade > 0 ? it.quantidade : 1);

/** Último valor pago por produto (mais recente por data e registro),
 *  com a variação do unitário contra a compra anterior. */
export async function ultimoValorPorProduto(): Promise<Record<string, UltimoValor>> {
  const { data } = await supabase
    .from('compras_itens')
    .select('produto_id, valor, quantidade, compras(data, created_at)');

  const itens = (data ?? []) as unknown as ItemComData[];
  // Mais recente primeiro: data desc, depois created_at desc.
  itens.sort((a, b) => {
    const da = a.compras?.data ?? '';
    const db = b.compras?.data ?? '';
    if (da !== db) return db.localeCompare(da);
    return (b.compras?.created_at ?? '').localeCompare(a.compras?.created_at ?? '');
  });

  const mapa: Record<string, UltimoValor> = {};
  const unitAtual: Record<string, number> = {};
  for (const it of itens) {
    if (!it.produto_id || !it.compras) continue;
    if (!mapa[it.produto_id]) {
      // Primeira ocorrência = compra mais recente.
      mapa[it.produto_id] = { valor: it.valor, data: it.compras.data };
      unitAtual[it.produto_id] = unitario(it);
    } else if (mapa[it.produto_id].anterior === undefined) {
      // Segunda = compra anterior, a única que interessa para a variação.
      const anterior = unitario(it);
      if (anterior > 0) {
        mapa[it.produto_id].anterior = anterior;
        mapa[it.produto_id].variacao = ((unitAtual[it.produto_id] - anterior) / anterior) * 100;
      }
    }
  }
  return mapa;
}

/** Histórico de um produto agrupado por mês (cada compra + subtotal). */
export async function historicoProduto(produtoId: string): Promise<HistoricoMes[]> {
  const { data } = await supabase
    .from('compras_itens')
    .select('valor, compras(data)')
    .eq('produto_id', produtoId);

  const itens = (data ?? []) as unknown as { valor: number; compras: { data: string } | null }[];
  const porMes: Record<string, HistoricoMes> = {};
  for (const it of itens) {
    const dataCompra = it.compras?.data;
    if (!dataCompra) continue;
    const mes = dataCompra.slice(0, 7); // YYYY-MM
    porMes[mes] ??= { mes, compras: [], subtotal: 0 };
    porMes[mes].compras.push({ data: dataCompra, valor: it.valor });
    porMes[mes].subtotal += it.valor;
  }

  return Object.values(porMes)
    .map((m) => ({
      ...m,
      compras: m.compras.sort((a, b) => b.data.localeCompare(a.data)),
    }))
    .sort((a, b) => b.mes.localeCompare(a.mes));
}

/** Total gasto em supermercado num mês-calendário. */
export async function totalMensal(ano: number, mes: number): Promise<number> {
  const inicio = `${ano}-${String(mes).padStart(2, '0')}-01`;
  const fim = `${ano}-${String(mes).padStart(2, '0')}-${new Date(ano, mes, 0).getDate()}`;

  const { data: compras } = await supabase
    .from('compras')
    .select('id')
    .gte('data', inicio)
    .lte('data', fim);
  const ids = (compras ?? []).map((c) => c.id);
  if (ids.length === 0) return 0;

  const { data: itens } = await supabase
    .from('compras_itens')
    .select('valor')
    .in('compra_id', ids);
  return (itens ?? []).reduce((s, it) => s + (it.valor ?? 0), 0);
}

// ── Registro de compra por NFC-e / manual (US3) ──────────────────────

/**
 * Preenche `produto_id_sugerido` dos itens usando as associações já
 * aprendidas (compras_apelidos), antes/depois da sugestão da IA.
 */
export async function aplicarApelidos(itens: NfceItem[]): Promise<NfceItem[]> {
  const { data } = await supabase.from('compras_apelidos').select('texto_cupom, produto_id');
  const mapa = new Map<string, string>();
  for (const a of data ?? []) mapa.set(a.texto_cupom, a.produto_id);

  return itens.map((it) => {
    const aprendido = mapa.get(normalizar(it.nome_cupom));
    return aprendido ? { ...it, produto_id_sugerido: aprendido, confianca: 'alta' } : it;
  });
}

/**
 * Grava uma compra com seus itens. Cria produtos novos escolhidos na
 * conferência, aprende os apelidos do cupom e é idempotente por chave_nfe.
 */
export async function salvarCompra(
  compra: { data: string; origem: 'cupom' | 'manual'; total?: number | null; chave_nfe?: string | null },
  itens: CompraItemInput[]
): Promise<void> {
  if (compra.chave_nfe) {
    const { data: existente } = await supabase
      .from('compras')
      .select('id')
      .eq('chave_nfe', compra.chave_nfe)
      .maybeSingle();
    if (existente) throw new Error('Esta nota fiscal já foi registrada.');
  }

  const { data: novaCompra, error: erroCompra } = await supabase
    .from('compras')
    .insert({
      data: compra.data,
      origem: compra.origem,
      total: compra.total ?? null,
      chave_nfe: compra.chave_nfe ?? null,
    })
    .select()
    .single();
  if (erroCompra) throw erroCompra;

  for (const item of itens) {
    let produtoId = item.produto_id ?? null;

    // Produto novo escolhido na conferência.
    if (!produtoId && item.novoProdutoNome) {
      const produto = await adicionarProduto(item.novoProdutoNome);
      produtoId = produto.id;
    }

    await supabase.from('compras_itens').insert({
      compra_id: novaCompra.id,
      produto_id: produtoId,
      valor: item.valor,
      quantidade: item.quantidade ?? null,
      nome_cupom: item.nome_cupom ?? null,
    });

    // Aprende a associação texto do cupom → produto.
    if (produtoId && item.nome_cupom) {
      await supabase
        .from('compras_apelidos')
        .upsert(
          { texto_cupom: normalizar(item.nome_cupom), produto_id: produtoId },
          { onConflict: 'texto_cupom' }
        );
    }
  }
}
