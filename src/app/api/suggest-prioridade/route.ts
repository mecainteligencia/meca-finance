import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders, limiteResposta } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { extrairJson } from '@/lib/extrair-json';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { nome, tipo_custo } = await req.json();

    if (!nome) {
      return NextResponse.json({ error: 'Nome obrigatório' }, { status: 400 });
    }

    const { apiKey, baseUrl, model } = await getAIConfig();

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Chave de IA não configurada' },
        { status: 503 }
      );
    }

    const tipoLabel = tipo_custo === 'fixo' ? 'custo fixo' : 'custo variável';

    const prompt = `Você classifica categorias de finanças pessoais por prioridade.

Categoria: "${nome}" (${tipoLabel})

Prioridades disponíveis:
- essencial: gastos de sobrevivência ou obrigações legais (aluguel, saúde, alimentação, educação, tributos)
- importante: gastos que melhoram qualidade de vida mas não são críticos (academia, streaming, lazer moderado)
- superfluo: gastos de luxo ou totalmente dispensáveis (restaurantes caros, assinaturas extras, compras impulsivas)

Responda SOMENTE com JSON válido:
{"prioridade": "essencial|importante|superfluo", "raciocinio": "explicação curta em português"}`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model,
        max_tokens: limiteResposta(model, 2000),
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content: 'Você classifica categorias financeiras por prioridade. Responda APENAS com JSON válido.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'Falha na API de IA' }, { status: 502 });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content ?? '';
    const resultado = extrairJson<{ prioridade?: unknown; raciocinio?: unknown }>(content);
    // O banco só aceita estes três valores: um "supérfluo" com acento vindo da IA,
    // aplicado na tela, faria a categoria falhar ao salvar.
    const prioridade = String(resultado?.prioridade ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    if (!['essencial', 'importante', 'superfluo'].includes(prioridade)) {
      return NextResponse.json({ error: 'Resposta inválida da IA' }, { status: 502 });
    }
    return NextResponse.json({ prioridade, raciocinio: String(resultado?.raciocinio ?? '') });
  } catch (err) {
    console.error('Erro suggest-prioridade:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
