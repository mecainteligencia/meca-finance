/**
 * Extrai o ÚLTIMO objeto JSON de nível superior de um texto e o parseia.
 * Modelos de raciocínio vazam o chain-of-thought (muitas vezes com exemplos
 * entre chaves) antes da resposta final; a resposta real é sempre o último
 * objeto balanceado. Também descarta blocos <think>...</think>.
 * Retorna null se não houver JSON válido.
 */
export function extrairJson<T = unknown>(texto: string): T | null {
  const limpo = texto.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const candidatos: string[] = [];
  let ini = -1, prof = 0, emString = false, escape = false;
  for (let i = 0; i < limpo.length; i++) {
    const c = limpo[i];
    if (emString) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') emString = false;
      continue;
    }
    if (c === '"') emString = true;
    else if (c === '{') { if (prof === 0) ini = i; prof++; }
    else if (c === '}' && prof > 0) {
      if (--prof === 0 && ini !== -1) { candidatos.push(limpo.slice(ini, i + 1)); ini = -1; }
    }
  }
  // Do último para o primeiro: a resposta real vem depois do raciocínio,
  // mas eventual prosa final com chaves inválidas não deve mascarar um JSON válido antes.
  for (let i = candidatos.length - 1; i >= 0; i--) {
    try { return JSON.parse(candidatos[i]) as T; } catch { /* tenta o anterior */ }
  }
  return null;
}
