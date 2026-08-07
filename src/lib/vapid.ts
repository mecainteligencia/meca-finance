'use client';

/**
 * Geração das chaves VAPID no próprio navegador.
 *
 * Evita o `npx web-push generate-vapid-keys` — que exigiria Node instalado e
 * terminal, justamente o que este app tenta poupar de quem só quer usar. A
 * chave privada nasce e morre na máquina do usuário: nenhum servidor externo
 * participa, ao contrário dos geradores VAPID online.
 *
 * Um par VAPID é só uma chave ECDSA P-256, que a Web Crypto API já sabe criar.
 * O formato esperado pelo protocolo (RFC 8292) é:
 *   - pública: os 65 bytes do ponto não comprimido (0x04 ‖ X ‖ Y), em base64url
 *   - privada: os 32 bytes do escalar, em base64url — que é exatamente o campo
 *     `d` do export JWK, já codificado
 */

export interface ParVapid {
  publicKey: string;
  privateKey: string;
}

function base64url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function gerarParVapid(): Promise<ParVapid> {
  const par = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true, // exportável: sem isso não há como ler as chaves para salvar
    ['sign', 'verify'],
  );

  const publicRaw = await crypto.subtle.exportKey('raw', par.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', par.privateKey);

  if (!privateJwk.d) throw new Error('Chave privada não pôde ser exportada.');

  return { publicKey: base64url(publicRaw), privateKey: privateJwk.d };
}

/** Segredo que protege a rota do cron de lembretes. Só precisa ser imprevisível. */
export function gerarSegredo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
