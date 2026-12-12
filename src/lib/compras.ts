import { supabase, buscarTudo } from './supabase';
import type {
  ComprasProduto,
  ComprasLista,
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

/** Produtos ativos da lista, ordenados por nome, já com as listas de cada um. */
export async function listarProdutos(): Promise<ComprasProduto[]> {
  const [{ data }, { data: vinculos }] = await Promise.all([
    buscarTudo((de, ate) => supabase.from('compras_produtos').select('*').eq('ativo', true).order('nome').order('id').range(de, ate)),
    buscarTudo((de, ate) => supabase.from('compras_lista_itens').select('lista_id, produto_id').order('lista_id').order('produto_id').range(de, ate)),
  ]);

  const porProduto: Record<string, string[]> = {};
  for (const v of vinculos ?? []) (porProduto[v.produto_id] ??= []).push(v.lista_id);

  return (data ?? []).map((p) => ({ ...p, listas: porProduto[p.id] ?? [] })) as ComprasProduto[];
}

/**
 * Cria um produto. Se já existir um ativo com o mesmo nome normalizado,
 * retorna o existente em vez de duplicar. Reativa um arquivado homônimo.
 */
export async function adicionarProduto(nome: string): Promise<ComprasProduto> {
  const limpo = nome.trim();
  if (!limpo) throw new Error('Informe o nome do produto.');

  const { data: existentes } = await buscarTudo((de, ate) => supabase
    .from('compras_produtos')
    .select('*')
    .order('id')
    .range(de, ate));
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

/** Renomeia um produto. O índice único por nome normalizado pode recusar —
 *  sem checar o erro, a tela recarregava com o nome antigo e nenhuma explicação. */
export async function renomearProduto(id: string, nome: string): Promise<void> {
  const limpo = nome.trim();
  if (!limpo) throw new Error('Informe o nome do produto.');
  const { error } = await supabase.from('compras_produtos').update({ nome: limpo }).eq('id', id);
  if (error) {
    throw new Error(error.code === '23505'
      ? `Já existe um produto chamado "${limpo}".`
      : 'Não foi possível renomear o produto.');
  }
}

/** Remove o produto da lista ativa (arquiva); o histórico é preservado. */
export async function inativarProduto(id: string): Promise<void> {
  await supabase.from('compras_produtos').update({ ativo: false }).eq('id', id);
}

// ── Listas personalizadas ────────────────────────────────────────────

/** Cores das listas: matizes distintos, para as etiquetas realmente diferenciarem. */
const CORES_LISTA = ['#B5ED7A', '#60a5fa', '#f472b6', '#fbbf24', '#a78bfa', '#2dd4bf'];

/** Listas cadastradas, por nome. */
export async function listarListas(): Promise<ComprasLista[]> {
  const { data } = await supabase.from('compras_listas').select('*').order('nome');
  return (data ?? []) as ComprasLista[];
}

/** Cria uma lista. O índice único no banco barra nome repetido.
 *  Sem cor informada, pega a próxima da paleta — duas listas seguidas com a
 *  mesma cor tornariam as etiquetas inúteis. */
export async function criarLista(nome: string, cor?: string): Promise<ComprasLista> {
  const limpo = nome.trim();
  if (!limpo) throw new Error('Informe o nome da lista.');

  const { count } = await supabase.from('compras_listas').select('id', { count: 'exact', head: true });
  const { data, error } = await supabase
    .from('compras_listas')
    .insert({ nome: limpo, cor_hex: cor ?? CORES_LISTA[(count ?? 0) % CORES_LISTA.length] })
    .select()
    .single();

  if (error) {
    // 23505 = unique_violation. Qualquer outro erro é outra coisa, e dizer
    // "nome repetido" para uma falha de rede manda o usuário caçar o problema errado.
    throw new Error(error.code === '23505'
      ? 'Já existe uma lista com esse nome.'
      : 'Não foi possível criar a lista. Tente de novo.');
  }
  return data as ComprasLista;
}

/** Apaga a lista. Os produtos continuam existindo — só saem desse recorte
 *  (o `on delete cascade` limpa os vínculos). */
export async function excluirLista(id: string): Promise<void> {
  await supabase.from('compras_listas').delete().eq('id', id);
}

/** Inclui o produto numa lista sem mexer nas outras em que ele já esteja.
 *  Usado ao digitar um nome com uma lista aberta — o produto pode já existir. */
export async function incluirProdutoNaLista(produtoId: string, listaId: string): Promise<void> {
  // Já estar na lista é o caso comum (digitar um nome que já existe): checar
  // antes evita depender do erro de chave duplicada para seguir em frente.
  const { data } = await supabase
    .from('compras_lista_itens')
    .select('produto_id')
    .eq('produto_id', produtoId)
    .eq('lista_id', listaId)
    .maybeSingle();
  if (data) return;

  await supabase.from('compras_lista_itens').insert({ lista_id: listaId, produto_id: produtoId });
}

/**
 * Define em quais listas o produto aparece.
 *
 * Inclui antes de remover, de propósito: são duas chamadas sem transação, e na
 * ordem inversa uma falha no meio deixaria o produto sem lista nenhuma. Assim o
 * pior caso é sobrar um vínculo antigo — visível na tela e corrigível num clique.
 */
export async function definirListasDoProduto(produtoId: string, listaIds: string[]): Promise<void> {
  const { data: atuais } = await supabase
    .from('compras_lista_itens')
    .select('lista_id')
    .eq('produto_id', produtoId);

  const antes = (atuais ?? []).map((v) => v.lista_id as string);
  const incluir = listaIds.filter((id) => !antes.includes(id));
  const remover = antes.filter((id) => !listaIds.includes(id));

  if (incluir.length) {
    const { error } = await supabase
      .from('compras_lista_itens')
      .insert(incluir.map((lista_id) => ({ lista_id, produto_id: produtoId })));
    if (error) throw new Error('Não foi possível salvar as listas do produto.');
  }

  if (remover.length) {
    const { error } = await supabase
      .from('compras_lista_itens')
      .delete()
      .eq('produto_id', produtoId)
      .in('lista_id', remover);
    if (error) throw new Error('Não foi possível salvar as listas do produto.');
  }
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
  // Paginado: cada compra soma vários itens, e a tabela passa de 1000 linhas cedo.
  const { data } = await buscarTudo((de, ate) => supabase
    .from('compras_itens')
    .select('produto_id, valor, quantidade, compras(data, created_at)')
    .order('id')
    .range(de, ate));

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
  const { data } = await buscarTudo<{ texto_cupom: string; produto_id: string }>((de, ate) =>
    supabase.from('compras_apelidos').select('texto_cupom, produto_id').order('id').range(de, ate));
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

  const comprados: string[] = [];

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

    if (produtoId) comprados.push(produtoId);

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

  // O que foi comprado sai do "Para comprar": senão o painel vira depósito do
  // que já está na despensa. Só os produtos desta compra — o resto continua
  // marcado. Falha aqui não invalida a compra, que já está gravada.
  if (comprados.length) {
    await supabase
      .from('compras_produtos')
      .update({ precisa_comprar: false })
      .in('id', comprados);
  }
}
