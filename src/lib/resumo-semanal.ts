import { supabaseAdmin } from './supabase-admin';
import { buscarTudo } from './supabase';
import { getAIConfig, buildAIHeaders, limiteResposta } from './config';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function addDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(a, m - 1, d + dias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export interface ResumoSemanal {
  total: number;
  mediaAnterior: number;
  variacao: number | null;   // % contra a média das 4 semanas anteriores
  topCategoria: string | null;
  topValor: number;
  frase: string;             // corpo pronto da notificação
}

/**
 * Fecha a semana anterior (os 7 dias antes de `hojeISO`) e compara com a média
 * das 4 semanas anteriores. A frase sai da IA quando há chave; senão, dos números.
 *
 * Parcelas compartilham a data_transacao, então uma compra em 10x entra inteira na
 * semana em que foi feita. É proposital: o resumo mede o que você se comprometeu a
 * gastar naquela semana, e um parcelamento grande é justamente o que vale sinalizar.
 */
export async function montarResumoSemanal(hojeISO: string): Promise<ResumoSemanal | null> {
  const inicioSemana = addDias(hojeISO, -7);
  const inicioJanela = addDias(hojeISO, -35);

  // Por data_transacao, não data_fatura: um resumo semanal fala de quando você gastou.
  // Fatura de cartão é sempre datada no dia 1º e jogaria o mês inteiro numa semana só.
  // Paginado: o banco devolve no máximo 1000 linhas por consulta, mesmo com .limit maior.
  const { data } = await buscarTudo((de, ate) => supabaseAdmin
    .from('transacoes')
    .select('valor, data_transacao, categorias(nome)')
    .lt('valor', 0)
    .gte('data_transacao', inicioJanela)
    .lt('data_transacao', hojeISO)
    .order('id')
    .range(de, ate));

  const linhas = (data ?? []) as unknown as {
    valor: number; data_transacao: string;
    categorias: { nome: string } | { nome: string }[] | null;
  }[];
  if (linhas.length === 0) return null;

  let total = 0;
  let totalAnterior = 0;
  const porCategoria: Record<string, number> = {};

  for (const t of linhas) {
    const dia = t.data_transacao;
    const abs = Math.abs(t.valor);
    if (dia >= inicioSemana) {
      total += abs;
      const cat = Array.isArray(t.categorias) ? t.categorias[0] : t.categorias;
      if (cat?.nome) porCategoria[cat.nome] = (porCategoria[cat.nome] ?? 0) + abs;
    } else {
      totalAnterior += abs;
    }
  }

  if (total === 0) return null;

  const mediaAnterior = totalAnterior / 4;
  const variacao = mediaAnterior > 0 ? ((total - mediaAnterior) / mediaAnterior) * 100 : null;
  const [topCategoria, topValor] = Object.entries(porCategoria)
    .sort(([, a], [, b]) => b - a)[0] ?? [null, 0];

  const numeros = [
    `Semana passada: ${brl.format(total)}`,
    variacao !== null ? `${variacao >= 0 ? '+' : ''}${variacao.toFixed(0)}% vs. média` : null,
    topCategoria ? `maior: ${topCategoria} (${brl.format(topValor)})` : null,
  ].filter(Boolean).join(' · ');

  return {
    total,
    mediaAnterior,
    variacao,
    topCategoria,
    topValor,
    frase: (await fraseDaIA(numeros)) ?? numeros,
  };
}

/** Uma frase curta de leitura humana. Falha em silêncio: os números já bastam. */
async function fraseDaIA(numeros: string): Promise<string | null> {
  try {
    const { apiKey, baseUrl, model } = await getAIConfig();
    if (!apiKey) return null;

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model,
        max_tokens: limiteResposta(model, 2000),
        temperature: 0.4,
        messages: [{
          role: 'user',
          content: `Escreva UMA frase curta (máx. 140 caracteres) em português para uma notificação de celular, `
            + `resumindo os gastos da semana de uma família. Seja direto e sem juízo de valor. `
            + `Não use emoji. Responda só a frase, sem aspas.\n\nDados: ${numeros}`,
        }],
      }),
    });
    if (!res.ok) return null;

    const json = await res.json();
    const frase = (json.choices?.[0]?.message?.content ?? '').trim().replace(/^["']|["']$/g, '');
    return frase.length > 3 && frase.length <= 200 ? frase : null;
  } catch {
    return null;
  }
}
