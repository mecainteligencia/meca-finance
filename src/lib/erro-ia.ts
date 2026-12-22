/**
 * Erro 404 da IA em português. Com corpo vazio, o endereço (Base URL) está errado;
 * com corpo, quase sempre é modelo fora de uso: repassa o substituto se o provedor sugerir um.
 */
export function erroIA404(modelo: string, corpo: string): string {
  if (!corpo.trim()) return 'Endereço da IA não encontrado (404). Confira a Base URL em Configurações → Inteligência (IA).';
  const sugerido = corpo.match(/use models\/([\w.-]+)/)?.[1];
  return `O modelo "${modelo}" não está disponível para a sua chave. Escolha outro em Configurações → Inteligência (IA)${sugerido ? `: o provedor sugere "${sugerido}"` : ''}.`;
}
