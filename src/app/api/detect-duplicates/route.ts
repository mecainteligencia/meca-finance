import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders, limiteResposta } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { extrairJson } from '@/lib/extrair-json';

interface ParDuplicata {
  indice: number;
  novo: { descricao: string; valor: number; data: string };
  existente: { descricao: string; valor: number; data: string };
}

interface ResultadoDuplicata {
  indice: number;
  motivo: string;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { pares }: { pares: ParDuplicata[] } = await req.json();

    if (!pares || pares.length === 0) {
      return NextResponse.json({ suspeitos: [] });
    }

    const { apiKey, baseUrl, model } = await getAIConfig();

    if (!apiKey) {
      // Sem IA (ela é opcional): avisa quem chamou, que decide o que fazer com os pares.
      return NextResponse.json({ suspeitos: [], semIA: true });
    }

    const listaFormatada = pares.map((p, i) =>
      `Par ${i + 1} (índice ${p.indice}):\n  Novo: "${p.novo.descricao}" | R$ ${Math.abs(p.novo.valor).toFixed(2)} | ${p.novo.data}\n  Existente: "${p.existente.descricao}" | R$ ${Math.abs(p.existente.valor).toFixed(2)} | ${p.existente.data}`
    ).join('\n\n');

    const prompt = `Você analisa pares de transações financeiras para identificar possíveis duplicatas.

Para cada par, avalie se o novo lançamento parece ser a mesma transação já existente no banco (mesmo estabelecimento, mesmo valor, datas próximas).

${listaFormatada}

Regras:
- Valores idênticos e descrições semanticamente iguais (mesmo lugar, variações de escrita) → suspeito
- Valores idênticos mas descrições claramente diferentes → não suspeito
- Pequenas variações de escrita (maiúsculas, espaços, abreviações) do mesmo estabelecimento → suspeito

Responda SOMENTE com JSON válido:
{"suspeitos": [{"indice": 0, "motivo": "descrição curta do motivo em português"}]}

Se não houver suspeitos, retorne: {"suspeitos": []}`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model,
        // Precisa caber um lote inteiro de pares na resposta (indice + motivo por par).
        // Com 400 a resposta truncava e suspeitas eram silenciosamente perdidas.
        max_tokens: limiteResposta(model, 1500),
        temperature: 0.0,
        messages: [
          {
            role: 'system',
            content: 'Você detecta duplicatas em transações financeiras. Responda APENAS com JSON válido.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      // Falha na IA não deve bloquear o import
      return NextResponse.json({ suspeitos: [] });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content ?? '';
    const resultado = extrairJson<{ suspeitos: ResultadoDuplicata[] }>(content);
    // Só índices que estavam no lote: um índice inventado marcaria a linha errada.
    const indices = new Set(pares.map(p => p.indice));
    const suspeitos = (Array.isArray(resultado?.suspeitos) ? resultado.suspeitos : [])
      .filter(s => s && indices.has(Number(s.indice)))
      .map(s => ({ indice: Number(s.indice), motivo: String(s.motivo ?? 'Parece a mesma transação') }));
    return NextResponse.json({ suspeitos });
  } catch (err) {
    console.error('Erro detect-duplicates:', err);
    // Nunca bloqueia o import
    return NextResponse.json({ suspeitos: [] });
  }
}
