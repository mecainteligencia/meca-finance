// Contas próprias / caixa único da família.
// Pix, TED ou transferência de/para essas contrapartes é movimentação INTERNA:
// não é receita nem despesa, não deve contar no total (o dinheiro só troca de bolso).
// A receita real já foi contada na conta onde o dinheiro caiu primeiro.
//
// A lista fica na tabela `transferencia_termos` do Supabase — cadastrada na tela
// Configurações > Contas internas, ou aprendida sozinha quando o usuário marca uma
// linha como transferência na importação de extrato. Por isso as funções daqui
// recebem os termos por parâmetro: este módulo roda tanto no client quanto no
// servidor, e cada lado busca a lista do seu jeito.

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Aceita texto cru ou já normalizado (a normalização é idempotente).
export function ehTransferenciaInterna(descricao: string, termos: string[] = []): boolean {
  const d = normalizar(descricao);
  return termos.some(t => t && d.includes(normalizar(t)));
}

// Pagamento de fatura de cartão próprio no extrato da conta à vista.
// NÃO é despesa nova — as compras já foram lançadas item a item na fatura do cartão.
// Contar o pagamento em bloco duplicaria todo o gasto do cartão.
// Detecção só pela identificação explícita "pagamento de fatura" (presente em cada banco).
export function ehPagamentoFatura(descricao: string): boolean {
  return normalizar(descricao).includes('pagamento de fatura');
}

// Extrai o nome da contraparte de uma linha de extrato, removendo os prefixos de
// Pix/TED/transferência e um eventual CNPJ/CPF na frente. É o identificador salvo
// quando o usuário marca uma linha como transferência, para reconhecê-la depois.
export function extrairContraparte(descricao: string): string {
  return normalizar(descricao)
    .replace(/^pix (enviado|recebido) (para|de) /, '')
    .replace(/^(ted|doc|transferencia|transf)( enviada| recebida| para| de)? /, '')
    .replace(/^[\d.\/-]+ /, '') // CNPJ/CPF na frente: "66.311.591 fulano" → "fulano"
    .trim();
}

// Classificação única usada na importação de CSV: transferência (conta própria
// cadastrada ou aprendida) ou pagamento de fatura. null = conta normal.
export function detectarNaoConta(
  descricao: string,
  termos: string[] = [],
): 'transferencia' | 'fatura' | null {
  const d = normalizar(descricao);
  if (ehTransferenciaInterna(d, termos)) return 'transferencia';
  if (d.includes('pagamento de fatura')) return 'fatura';
  return null;
}
