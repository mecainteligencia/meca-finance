import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, getGeneralConfig, buildAIHeaders } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { extrairJson } from '@/lib/extrair-json';

interface ResumoMes {
  saldoAVista: number;
  totalFixos: number;
  totalVariaveis: number;
  totalFaturasCartao: number;
}

interface TopCategoria {
  nome: string;
  valor: number;
}

export interface InsightMensal {
  status: 'positivo' | 'neutro' | 'alerta';
  titulo: string;
  insights: { icone: string; texto: string }[];
  alerta: string | null;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const {
      mes,
      ano,
      resumo,
      resumoAnterior,
      topCategorias,
    }: {
      mes: number;
      ano: number;
      resumo: ResumoMes;
      resumoAnterior?: ResumoMes;
      topCategorias: TopCategoria[];
    } = await req.json();

    if (!mes || !ano || !resumo) {
      return NextResponse.json({ error: 'Parâmetros obrigatórios' }, { status: 400 });
    }

    const { apiKey, baseUrl, model } = await getAIConfig();

    if (!apiKey) {
      return NextResponse.json({ error: 'Chave de IA não configurada' }, { status: 503 });
    }

    const { nomePessoa1, nomePessoa2 } = await getGeneralConfig();
    const nomeMes = new Date(ano, mes - 1, 1).toLocaleString('pt-BR', { month: 'long' });
    const totalGastos = resumo.totalFixos + resumo.totalVariaveis + resumo.totalFaturasCartao;
    const totalGastosAnt = resumoAnterior
      ? resumoAnterior.totalFixos + resumoAnterior.totalVariaveis + resumoAnterior.totalFaturasCartao
      : null;

    const variacaoPct = totalGastosAnt && totalGastosAnt > 0
      ? ((totalGastos - totalGastosAnt) / totalGastosAnt * 100)
      : null;

    const topStr = topCategorias.slice(0, 5).map(c =>
      `${c.nome}: R$ ${c.valor.toFixed(2)}`
    ).join(', ');

    const prompt = `Você é um consultor financeiro pessoal. Analise o mês de ${nomeMes}/${ano} da família ${nomePessoa1} ${nomePessoa2} e retorne um JSON com insights visuais.

DADOS:
- Total gastos: R$ ${totalGastos.toFixed(2)}
- Fixos: R$ ${resumo.totalFixos.toFixed(2)} | Variáveis: R$ ${resumo.totalVariaveis.toFixed(2)} | Cartões: R$ ${resumo.totalFaturasCartao.toFixed(2)}
- Saldo à vista: R$ ${resumo.saldoAVista.toFixed(2)}
${variacaoPct !== null ? `- Variação vs anterior: ${variacaoPct > 0 ? '+' : ''}${variacaoPct.toFixed(0)}%` : ''}
${topStr ? `- Top categorias: ${topStr}` : ''}

Responda SOMENTE com este JSON (sem markdown, sem texto fora do JSON):
{
  "status": "positivo",
  "titulo": "frase curta do balanço geral (máx 5 palavras)",
  "insights": [
    {"icone": "📉", "texto": "frase curta com número concreto"},
    {"icone": "🏠", "texto": "frase curta com número concreto"},
    {"icone": "💡", "texto": "dica prática em 1 frase"}
  ],
  "alerta": "frase de alerta se houver algo preocupante, ou null"
}

Regras para status: "positivo" (saldo positivo e gastos controlados), "neutro" (saldo zerado ou leve variação), "alerta" (saldo negativo ou gastos muito altos).
Use emojis relevantes nos ícones. Seja direto e use valores em R$ nos textos.`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model,
        max_tokens: 350,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content: 'Você gera insights financeiros visuais em JSON. Responda APENAS com JSON válido.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'Falha na API de IA' }, { status: 502 });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content?.trim() ?? '';
    const bruto = extrairJson<Partial<InsightMensal>>(content);
    if (!bruto?.titulo) {
      return NextResponse.json({ error: 'Resposta inválida da IA' }, { status: 502 });
    }
    // No formato que a tela desenha: uma lista faltando derrubava o card do Início.
    const insight: InsightMensal = {
      status: bruto.status === 'positivo' || bruto.status === 'alerta' ? bruto.status : 'neutro',
      titulo: String(bruto.titulo),
      insights: (Array.isArray(bruto.insights) ? bruto.insights : [])
        .filter(i => i && i.texto)
        .map(i => ({ icone: String(i.icone ?? '•'), texto: String(i.texto) })),
      alerta: bruto.alerta ? String(bruto.alerta) : null,
    };

    // Cache na tabela configuracoes (JSON stringificado)
    const chave = `analise_mensal_${ano}_${String(mes).padStart(2, '0')}`;
    await supabaseAdmin
      .from('configuracoes')
      .upsert(
        { chave, valor: JSON.stringify(insight), updated_at: new Date().toISOString() },
        { onConflict: 'chave' }
      );

    return NextResponse.json({ insight, chave });
  } catch (err) {
    console.error('Erro analise-mensal:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
