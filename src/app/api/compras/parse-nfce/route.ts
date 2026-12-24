import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders, limiteResposta } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { erroIA404 } from '@/lib/erro-ia';
import type { NfceParseResult } from '@/types';
import { extrairJson } from '@/lib/extrair-json';
import { limparNota } from '@/lib/nota-fiscal';

/**
 * Recebe o link da NFC-e (obtido pelo QR Code do cupom), busca a página
 * pública da SEFAZ e usa a IA já configurada para extrair os itens e
 * sugerir o produto correspondente da lista. Não persiste nada — a
 * gravação é feita pelo client após a conferência do usuário.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { url, produtos } = await req.json();

    // Só sites de governo (as SEFAZ estaduais): o servidor busca o endereço recebido,
    // e sem esse limite serviria para buscar qualquer coisa em nome do app.
    let host = '';
    try { host = new URL(url).hostname; } catch { /* inválido */ }
    if (!/^https?:\/\//i.test(url) || !host.endsWith('.gov.br')) {
      return NextResponse.json({ error: 'Link da NFC-e inválido.' }, { status: 400 });
    }
    if (!Array.isArray(produtos)) {
      return NextResponse.json({ error: 'Lista de produtos ausente.' }, { status: 400 });
    }

    const { apiKey, baseUrl, model } = await getAIConfig();
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Chave de IA não configurada. Configure nas Configurações → Inteligência (IA).' },
        { status: 503 }
      );
    }

    // Busca a página pública da NFC-e na SEFAZ do estado.
    let html: string;
    try {
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FinanceiroOD/1.0)' },
        signal: AbortSignal.timeout(20000),
      });
      if (!resp.ok) throw new Error(`status ${resp.status}`);
      html = await resp.text();
    } catch (e) {
      console.error('Erro ao buscar NFC-e:', e);
      return NextResponse.json(
        { error: 'Não foi possível acessar a nota fiscal. Verifique o link e tente novamente.' },
        { status: 502 }
      );
    }

    // Reduz o HTML ao texto para caber no contexto do modelo.
    const texto = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 12000);

    const listaProdutos = (produtos as { id: string; nome: string }[])
      .map((p) => `${p.id} = ${p.nome}`)
      .join('\n');

    const sistemaMsg =
      'Você é um extrator de dados de cupom fiscal (NFC-e). Responda SEMPRE e SOMENTE com um objeto JSON válido, sem texto antes ou depois, sem blocos de código markdown.';

    const prompt = `Extraia os dados desta consulta de NFC-e (nota fiscal de consumidor).

PRODUTOS EXISTENTES (formato "id = nome"):
${listaProdutos || '(nenhum)'}

Para cada item comprado, sugira o "produto_id_sugerido" do produto existente que corresponde ao item do cupom (nomes de cupom costumam ser abreviados, ex.: "QJO MUSS FAT" = "Queijo mussarela fatiado"). Se nenhum produto existente corresponder com segurança, use null.

Responda APENAS com este JSON:
{"data":"YYYY-MM-DD","chave_nfe":"chave de acesso da nota ou null","total":123.45,"itens":[{"nome_cupom":"texto do item no cupom","valor":12.34,"quantidade":1,"produto_id_sugerido":"id ou null","confianca":"alta"}]}

Regras:
- "valor": valor total pago no item (número positivo)
- "data": data de emissão da nota (YYYY-MM-DD)
- "confianca": "alta" | "media" | "baixa" para a correspondência do produto
- Não invente itens; extraia somente o que está na nota

CONTEÚDO DA NOTA:
${texto}`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model: model || 'gemini-2.5-flash',
        max_tokens: limiteResposta(model || '', 4096),
        temperature: 0,
        messages: [
          { role: 'system', content: sistemaMsg },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      let errBody = '';
      try { errBody = await response.text(); } catch { /* ignore */ }
      console.error('Erro API IA parse-nfce:', response.status, errBody);
      return NextResponse.json(
        { error: response.status === 404 ? erroIA404(model, errBody) : `Erro na IA (${response.status}). Verifique as Configurações ou tente novamente.` },
        { status: 502 }
      );
    }

    const data = await response.json();
    const content = (data.choices?.[0]?.message?.content ?? '').trim();

    const resultado = extrairJson<NfceParseResult>(content);
    if (!resultado) {
      console.error('JSON não encontrado na resposta da IA:', content.slice(0, 300));
      return NextResponse.json(
        { error: 'O modelo retornou uma resposta inesperada. Tente novamente.' },
        { status: 500 }
      );
    }
    return NextResponse.json(limparNota(resultado, produtos as { id: string }[]));
  } catch (err) {
    console.error('Erro parse-nfce:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
