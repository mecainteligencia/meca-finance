export type TipoCusto = 'fixo' | 'variavel';
export type TipoPagamento = 'a_vista' | 'cartao_credito';
export type Prioridade = 'essencial' | 'importante' | 'superfluo';

export interface Categoria {
  id: string;
  nome: string;
  tipo_custo: TipoCusto;
  prioridade: Prioridade;
  limite_orcamento: number;
  icone: string;
  cor_hex: string;
  valor_previsto?: number | null;
  metodo_pagamento_id?: string | null;
  metodos_pagamento?: MetodoPagamento | null;
}

export const PRIORIDADES: { id: Prioridade; label: string; cor: string; bg: string }[] = [
  { id: 'essencial',  label: 'Essencial',  cor: '#34d399', bg: 'rgba(52,211,153,0.12)' },
  { id: 'importante', label: 'Importante', cor: '#fbbf24', bg: 'rgba(251,191,36,0.12)' },
  { id: 'superfluo',  label: 'Supérfluo',  cor: '#94a3b8', bg: 'rgba(148,163,184,0.12)' },
];

export interface MetodoPagamento {
  id: string;
  nome: string;
  tipo: TipoPagamento;
  dia_vencimento?: number | null;
  dia_fechamento?: number | null;
}

export interface Transacao {
  id: string;
  metodo_pagamento_id: string;
  categoria_id: string;
  descricao: string;
  valor: number;
  data_transacao: string;
  data_fatura?: string | null;
  criado_por: string;
  created_at: string;
  pago: boolean;
  pago_em?: string | null;
  parcela_num?: number | null;
  parcela_total?: number | null;
  grupo_parcela?: string | null;
  origem_receita_id?: string | null;
  receita_recorrente_id?: string | null;
  /** Conta do calendário que este lançamento quitou. Vinculado à mão. */
  pagamento_mensal_id?: string | null;
  categorias?: Categoria | null;
  metodos_pagamento?: MetodoPagamento | null;
  origens_receita?: OrigemReceita | null;
}

/**
 * Recorrente "sem prazo" é gravada com um horizonte de 100 anos em vez de uma
 * coluna nova: todo filtro do app já é `inicio <= mês < inicio + meses` e
 * continua valendo sem alteração. Só o modal precisa saber do sentinela.
 */
export const MESES_SEM_PRAZO = 1200;

/** Receita recorrente: gera previsões virtuais nos meses futuros até `meses` a partir de `inicio`. */
export interface ReceitaRecorrente {
  id: string;
  descricao: string;
  valor: number;
  dia_previsto: number;
  metodo_pagamento_id: string;
  origem_receita_id?: string | null;
  inicio: string;              // YYYY-MM-DD (primeiro dia do mês de início)
  meses: number;               // quantos meses pra frente o valor é previsto
  ativo: boolean;
  criado_por: string;
  created_at?: string;
  metodos_pagamento?: MetodoPagamento | null;
  origens_receita?: OrigemReceita | null;
}

export interface OrigemReceita {
  id: string;
  nome: string;
}

export interface RegraCategorizacao {
  id: string;
  termo_busca: string;
  categoria_id_sugerida: string;
  metodo_pagamento_id_sugerido?: string | null;
}

export interface AISugestao {
  categoria_id?: string;
  metodo_pagamento_id?: string;
  categoria_nome?: string;
  metodo_nome?: string;
  confianca: 'alta' | 'media' | 'baixa';
  raciocinio?: string;
}

export interface ResumoDashboard {
  saldoAVista: number;
  totalFixos: number;
  totalVariaveis: number;
  totalFaturasCartao: number;
}

export interface GastoPorCategoria {
  categoria: Categoria;
  total: number;
  percentual: number;
}

export interface FiltroMes {
  ano: number;
  mes: number;
}

// Membros da família: cadastrados em Configurações > Personalização e lidos pelo
// hook useMembros() em src/lib/membros.ts (a lista vem do banco, não é constante).

// ── Feature 003: Chat com IA ──────────────────────────────────────────────

export type AutorChat = 'user' | 'assistant';

/** Proposta de transação estruturada, pendente de confirmação. Não persiste até ser confirmada. */
export interface PropostaTransacao {
  tipo: 'despesa' | 'receita';
  descricao: string;
  valor: number;                       // sempre positivo
  data: string;                        // YYYY-MM-DD
  categoria_id: string | null;
  metodo_pagamento_id: string | null;
  origem_receita_id: string | null;
  criado_por: string | null;
  parcelas: number;                    // default 1
  mes_fatura?: string | null;          // YYYY-MM — corrige o mês da fatura; vazio = usa dia_fechamento
  camposFaltando: string[];            // ex.: ['metodo_pagamento_id','criado_por'] — bloqueia confirmar
  confianca?: 'alta' | 'media' | 'baixa';
}

/** Um item detectado num extrato (US3). */
export interface ItemLote {
  descricao: string;
  valor: number;
  data: string;
  tipo: 'despesa' | 'receita';
  hash: string;
  duplicado: boolean;
  removido: boolean;
}

/** Resumo de importação em lote (US3). */
export interface PropostaLote {
  itens: ItemLote[];
  total: number;
  quantidade: number;
  ignorados: number;
}

/** Uma mensagem da conversa — vive só na sessão (não persiste). */
export interface MensagemChat {
  id: string;
  autor: AutorChat;
  conteudo: string;
  proposta?: PropostaTransacao | null;
  lote?: PropostaLote | null;
}

// ── Compras de supermercado (feature 004) ────────────────────────────

/** Produto da lista de compras. Marcado (`precisa_comprar`) = precisa comprar. */
export interface ComprasProduto {
  id: string;
  nome: string;
  precisa_comprar: boolean;
  ativo: boolean;
  created_at?: string;
  /** IDs das listas personalizadas onde o produto aparece. Um produto pode estar
   *  em várias (arroz é "Mercado" e "Cesta básica"). Preenchido por listarProdutos. */
  listas?: string[];
}

/** Lista personalizada de produtos — um recorte do catálogo, ex.: "Feira", "Farmácia". */
export interface ComprasLista {
  id: string;
  nome: string;
  cor_hex: string;
  created_at?: string;
}

/** Evento de compra no supermercado, agrupando itens. */
export interface Compra {
  id: string;
  data: string;              // YYYY-MM-DD
  origem: 'cupom' | 'manual';
  total?: number | null;
  chave_nfe?: string | null;
  created_at?: string;
}

/** Item comprado — valor pago por um produto numa compra. */
export interface CompraItem {
  id: string;
  compra_id: string;
  produto_id: string | null;
  valor: number;
  quantidade?: number | null;
  nome_cupom?: string | null;
  created_at?: string;
}

/** Associação aprendida: texto do item no cupom → produto da lista. */
export interface CompraApelido {
  id: string;
  texto_cupom: string;
  produto_id: string;
  created_at?: string;
}

/** Item identificado no cupom, retornado por /api/compras/parse-nfce. */
export interface NfceItem {
  nome_cupom: string;
  valor: number;
  quantidade?: number | null;
  produto_id_sugerido: string | null;
  confianca: 'alta' | 'media' | 'baixa';
}

/** Resultado do parse de uma NFC-e. */
export interface NfceParseResult {
  data: string;              // YYYY-MM-DD
  chave_nfe: string | null;
  total: number | null;
  itens: NfceItem[];
}

/** Item pronto para gravação, após conferência do usuário. */
export interface CompraItemInput {
  produto_id?: string | null;   // produto existente escolhido
  novoProdutoNome?: string;     // ou nome de um produto novo a criar
  valor: number;
  quantidade?: number | null;
  nome_cupom?: string | null;
}

/** Último valor gasto com um produto e a data correspondente. */
export interface UltimoValor {
  valor: number;
  data: string;              // YYYY-MM-DD
  /** Preço unitário da compra anterior, quando existe uma. */
  anterior?: number;
  /** Variação percentual do unitário contra a compra anterior. */
  variacao?: number;
}

/** Uma compra individual dentro do histórico mensal de um produto. */
export interface HistoricoCompra {
  data: string;              // YYYY-MM-DD
  valor: number;
}

/** Histórico de um produto agrupado por mês. */
export interface HistoricoMes {
  mes: string;               // YYYY-MM
  compras: HistoricoCompra[];
  subtotal: number;
}
