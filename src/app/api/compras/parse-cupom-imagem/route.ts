import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders, limiteResposta } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { erroIA404 } from '@/lib/erro-ia';
import type { NfceParseResult } from '@/types';
import { extrairJson } from '@/lib/extrair-json';
import { limparNota } from '@/lib/nota-fiscal';

/**
 * Recebe a FOTO de um cupom fiscal de supermercado (base64) e usa a IA
 * de visão já configurada para extrair os itens e sugerir o produto
 * correspondente da lista. Mesmo formato de resposta de parse-nfce, para
 * reaproveitar a tela de conferência. Não persiste nada.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { base64, mimeType, produtos } = await req.json();

    if (!base64) {
      return NextResponse.json({ error: 'Imagem obrigatória.' }, { status: 400 });
    }
    if (!Array.isArray(produtos)) {
      return NextResponse.json({ error: 'Lista de produtos ausente.' }, { status: 400 });
    }

    const { apiKey, baseUrl, modelVisao } = await getAIConfig();
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Chave de IA não configurada. Configure nas Configurações → Inteligência (IA).' },
        { status: 503 }
      );
    }

    const listaProdutos = (produtos as { id: string; nome: string }[])
      .map((p) => `${p.id} = ${p.nome}`)
      .join('\n');

    const sistemaMsg =
      'Você é um extrator de dados de cupom fiscal de supermercado. Responda SEMPRE e SOMENTE com um objeto JSON válido, sem texto antes ou depois, sem blocos de código markdown.';

    const prompt = `Esta é a foto de um cupom fiscal de supermercado. Extraia os itens comprados.

PRODUTOS EXISTENTES (formato "id = nome"):
${listaProdutos || '(nenhum)'}

Para cada item comprado, sugira o "produto_id_sugerido" do produto existente que corresponde ao item do cupom (nomes de cupom costumam ser abreviados, ex.: "QJO MUSS FAT" = "Queijo mussarela fatiado"). Se nenhum produto existente corresponder com segurança, use null.

Responda APENAS com este JSON:
{"data":"YYYY-MM-DD","chave_nfe":null,"total":123.45,"itens":[{"nome_cupom":"texto do item no cupom","valor":12.34,"quantidade":1,"produto_id_sugerido":"id ou null","confianca":"alta"}]}

Regras:
- "valor": valor total pago no item (número positivo). Se houver preço unitário e quantidade, use o total do item.
- "data": data de emissão impressa no cupom (YYYY-MM-DD); se ilegível, use null.
- "confianca": "alta" | "media" | "baixa" para a correspondência do produto (use "baixa" também quando o texto do item estiver difícil de ler)
- Não invente itens; extraia somente o que estiver legível no cupom`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model: modelVisao || 'gemini-2.5-flash',
        max_tokens: limiteResposta(modelVisao || '', 4096),
        temperature: 0,
        messages: [
          { role: 'system', content: sistemaMsg },
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType ?? 'image/jpeg'};base64,${base64}` },
              },
              { type: 'text', text: prompt },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      let errBody = '';
      try { errBody = await response.text(); } catch { /* ignore */ }
      console.error('Erro API IA parse-cupom-imagem:', response.status, errBody);

      let mensagem: string;
      if (response.status === 400) {
        mensagem = 'Requisição inválida (400) — o modelo configurado pode não suportar imagens. Verifique o modelo nas Configurações.';
      } else if (response.status === 401) {
        mensagem = 'Chave de API inválida ou expirada (401). Atualize a chave nas Configurações.';
      } else if (response.status === 404) {
        mensagem = erroIA404(modelVisao, errBody);
      } else if (response.status === 429) {
        mensagem = 'Limite de requisições atingido (429). Aguarde e tente novamente.';
      } else {
        mensagem = `Erro na IA (${response.status}). Verifique as Configurações ou tente novamente.`;
      }
      return NextResponse.json({ error: mensagem }, { status: 502 });
    }

    const data = await response.json();
    const content = (data.choices?.[0]?.message?.content ?? '').trim();

    const resultado = extrairJson<NfceParseResult>(content);
    if (!resultado) {
      console.error('JSON não encontrado na resposta da IA:', content.slice(0, 300));
      return NextResponse.json(
        {
          error:
            'O modelo não retornou os itens. Tente uma foto mais nítida e reta. Se persistir, o modelo de IA configurado pode não suportar imagens — verifique em Configurações → Inteligência (IA).',
        },
        { status: 422 }
      );
    }
    return NextResponse.json(limparNota(resultado, produtos as { id: string }[]));
  } catch (err) {
    console.error('Erro parse-cupom-imagem:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
