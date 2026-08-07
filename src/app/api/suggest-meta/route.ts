import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { extrairJson } from '@/lib/extrair-json';
import { mesCompetencia } from '@/lib/dateUtils';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { categoria_id, nome } = await req.json();

    if (!categoria_id) {
      return NextResponse.json({ error: 'categoria_id obrigatório' }, { status: 400 });
    }

    // A meta é cobrada por competência na tela de Metas, então a sugestão mede no mesmo
    // regime — senão calibra num regime e cobra em outro.
    // Os 3 meses completos anteriores; o mês corrente fica de fora por ser parcial.
    const hoje = new Date();
    const meses: string[] = [];
    for (let i = 3; i >= 1; i--) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
      meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    // Uma parcela em até 60x pode competir no mais antigo desses meses, daí a janela larga.
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 63, 1);
    const desde = `${ini.getFullYear()}-${String(ini.getMonth() + 1).padStart(2, '0')}-01`;
    const fimD = new Date(hoje.getFullYear(), hoje.getMonth(), 0); // último dia do mês anterior
    const ate = `${fimD.getFullYear()}-${String(fimD.getMonth() + 1).padStart(2, '0')}-${String(fimD.getDate()).padStart(2, '0')}`;

    const { data: transacoes } = await supabaseAdmin
      .from('transacoes')
      .select('valor, data_transacao, parcela_num')
      .eq('categoria_id', categoria_id)
      .lt('valor', 0)
      .gte('data_transacao', desde)
      .lte('data_transacao', ate)
      .limit(5000);

    if (!transacoes || transacoes.length === 0) {
      return NextResponse.json(
        { error: 'Sem histórico de gastos nos últimos 3 meses para esta categoria' },
        { status: 404 }
      );
    }

    // Agrupa por mês de competência e calcula média mensal
    const porMes: Record<string, number> = {};
    for (const t of transacoes) {
      const mes = mesCompetencia(t.data_transacao, t.parcela_num);
      if (!meses.includes(mes)) continue;
      porMes[mes] = (porMes[mes] ?? 0) + Math.abs(t.valor);
    }
    const totaisMensais = Object.values(porMes);
    // A janela é larga por causa das parcelas: pode voltar linhas e ainda assim nenhuma
    // competir nos 3 meses analisados.
    if (totaisMensais.length === 0) {
      return NextResponse.json(
        { error: 'Sem histórico de gastos nos últimos 3 meses para esta categoria' },
        { status: 404 }
      );
    }
    const mediaHistorico = totaisMensais.reduce((a, b) => a + b, 0) / totaisMensais.length;

    const { apiKey, baseUrl, model } = await getAIConfig();

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Chave de IA não configurada' },
        { status: 503 }
      );
    }

    const prompt = `Você é um consultor de finanças pessoais. Analise os gastos mensais da categoria "${nome}" e sugira uma meta de orçamento razoável.

Média mensal dos últimos 3 meses: R$ ${mediaHistorico.toFixed(2)}
Meses analisados: ${totaisMensais.length}
Gastos por mês: ${totaisMensais.map(v => `R$ ${v.toFixed(2)}`).join(', ')}

Sugira uma meta mensal que seja desafiadora mas alcançável. Se os gastos já forem baixos, mantenha ou reduza levemente. Se forem altos, sugira redução de 10-20%.

Responda SOMENTE com JSON válido:
{"valor_sugerido": 380.00, "raciocinio": "explicação curta em português do motivo"}`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model,
        max_tokens: 150,
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content: 'Você sugere metas de orçamento para finanças pessoais. Responda APENAS com JSON válido.',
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
    const sugestao = extrairJson<{ valor_sugerido?: unknown; raciocinio?: string }>(content);
    if (!sugestao) {
      return NextResponse.json({ error: 'Resposta inválida da IA' }, { status: 502 });
    }
    return NextResponse.json({
      valor_sugerido: Number(sugestao.valor_sugerido) || Math.round(mediaHistorico * 0.9 * 100) / 100,
      media_historico: Math.round(mediaHistorico * 100) / 100,
      raciocinio: sugestao.raciocinio ?? '',
    });
  } catch (err) {
    console.error('Erro suggest-meta:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
