import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders, limiteResposta } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { erroIA404 } from '@/lib/erro-ia';
import { extrairJson } from '@/lib/extrair-json';
import { hojeISO, dataPlausivel } from '@/lib/dateUtils';

export interface LancamentoExtrato {
  descricao: string;
  valor: number;                 // sempre positivo
  data: string;                  // YYYY-MM-DD
  tipo: 'despesa' | 'receita';
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { base64, mimeType, texto }: { base64?: string; mimeType?: string; texto?: string } = await req.json();

    if (!base64 && !texto) {
      return NextResponse.json({ error: 'Extrato obrigatório (imagem ou texto)' }, { status: 400 });
    }

    const { apiKey, baseUrl, model, modelVisao } = await getAIConfig();
    if (!apiKey) {
      return NextResponse.json({ error: 'Chave de IA não configurada. Configure nas Configurações → Inteligência (IA).' }, { status: 503 });
    }
    // Imagem exige modelo de visão; texto puro usa o modelo de texto.
    const modeloUsado = base64 ? modelVisao : model;

    const hoje = hojeISO();
    const sistemaMsg = `Você é um extrator de extratos financeiros. Responda SEMPRE e SOMENTE com um objeto JSON válido, sem markdown, sem texto fora do JSON.`;

    const instrucoes = `Extraia TODOS os lançamentos deste extrato bancário/cartão. Ignore saldos, totais e cabeçalhos — apenas as transações.

Responda APENAS com este JSON:
{"lancamentos":[{"descricao":"estabelecimento/descrição","valor":123.45,"data":"YYYY-MM-DD","tipo":"despesa"}]}

Regras:
- "valor": SEMPRE número positivo; "tipo" define despesa (saída/débito) ou receita (entrada/crédito).
- "data": formato YYYY-MM-DD. Se o ano não aparecer, use ${hoje.slice(0, 4)}.
- Interprete valores no formato brasileiro (1.234,56).
- Se não houver lançamentos legíveis, responda {"lancamentos":[]}.`;

    const userContent = base64
      ? [
          { type: 'image_url', image_url: { url: `data:${mimeType ?? 'image/jpeg'};base64,${base64}` } },
          { type: 'text', text: instrucoes },
        ]
      : `${instrucoes}\n\nEXTRATO:\n${texto}`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model: modeloUsado,
        max_tokens: limiteResposta(modeloUsado, 2048),
        temperature: 0,
        messages: [
          { role: 'system', content: sistemaMsg },
          { role: 'user', content: userContent },
        ],
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      console.error('Erro API parse-extrato:', response.status, errBody);
      const mensagem = response.status === 400
        ? 'O modelo configurado pode não suportar leitura de imagens. Verifique o modelo nas Configurações.'
        : response.status === 404 ? erroIA404(modeloUsado, errBody)
        : `Erro na IA (${response.status}). Verifique as Configurações ou tente novamente.`;
      return NextResponse.json({ error: mensagem }, { status: 502 });
    }

    const data = await response.json();
    const content = (data.choices?.[0]?.message?.content ?? '').trim();

    const parsed = extrairJson<{ lancamentos?: LancamentoExtrato[] }>(content);
    if (!parsed) {
      return NextResponse.json({ lancamentos: [] });
    }

    const lancamentos: LancamentoExtrato[] = (parsed.lancamentos ?? [])
      // Data que não existe ou cai longe de hoje é leitura errada da IA: a linha sai.
      .filter(l => l && l.descricao && dataPlausivel(l.data, 3650) && Number(l.valor) > 0)
      .map(l => ({
        descricao: String(l.descricao).trim(),
        valor: Math.abs(Number(l.valor)),
        data: l.data,
        tipo: l.tipo === 'receita' ? 'receita' : 'despesa',
      }));

    return NextResponse.json({ lancamentos });
  } catch (err) {
    console.error('Erro parse-extrato:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
