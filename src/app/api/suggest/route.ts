import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders, limiteResposta } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { normalizar } from '@/lib/recorrentes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extrairJson(texto: string): any {
  // 1. Parse direto (resposta limpa)
  try { return JSON.parse(texto); } catch { /* continua */ }
  // 2. Bloco markdown ```json ... ```
  const blocoMd = texto.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (blocoMd) { try { return JSON.parse(blocoMd[1].trim()); } catch { /* continua */ } }
  // 3. Array: do primeiro [ ao último ]
  const iniArr = texto.indexOf('[');
  const fimArr = texto.lastIndexOf(']');
  if (iniArr !== -1 && fimArr > iniArr) {
    try { return JSON.parse(texto.slice(iniArr, fimArr + 1)); } catch { /* continua */ }
  }
  // 4. Objeto: do primeiro { ao último }
  const iniObj = texto.indexOf('{');
  const fimObj = texto.lastIndexOf('}');
  if (iniObj !== -1 && fimObj > iniObj) {
    try { return JSON.parse(texto.slice(iniObj, fimObj + 1)); } catch { /* continua */ }
  }
  return null;
}

interface HistoricoEntrada {
  descricao: string;
  categoria?: string | null;      // nome (formato antigo)
  categoria_id?: string | null;   // id (preferido)
}

interface Habito {
  categoria_id: string;
  vezes: number;        // quantas vezes a categoria vencedora foi usada
  unanime: boolean;     // nenhuma outra categoria foi usada nessa descrição
}

/**
 * Descrição normalizada → categoria que o usuário mais usou.
 * É a "memória": o que ele já classificou vale mais que o palpite do modelo.
 *
 * `normalizar` remove dígitos, então descrições genéricas colidem ("PIX 123" e
 * "PIX 987" viram "pix"). Por isso o mapa guarda a força da evidência, e só um
 * hábito forte pode dispensar a IA — o resto vira dica no prompt.
 */
function mapaHabitos(
  historico: HistoricoEntrada[],
  categorias: { id: string; nome: string }[],
): Map<string, Habito> {
  const porNome = new Map(categorias.map(c => [c.nome.toLowerCase(), c.id]));
  const contagem = new Map<string, Map<string, number>>();

  for (const t of historico) {
    const id = t.categoria_id ?? (t.categoria ? porNome.get(t.categoria.toLowerCase()) : null);
    if (!id || !t.descricao) continue;
    const chave = normalizar(t.descricao);
    if (chave.length < 3) continue;
    const votos = contagem.get(chave) ?? new Map<string, number>();
    votos.set(id, (votos.get(id) ?? 0) + 1);
    contagem.set(chave, votos);
  }

  const mapa = new Map<string, Habito>();
  for (const [chave, votos] of contagem) {
    const ordenados = [...votos.entries()].sort(([, a], [, b]) => b - a);
    const [categoria_id, vezes] = ordenados[0];
    mapa.set(chave, { categoria_id, vezes, unanime: ordenados.length === 1 });
  }
  return mapa;
}

/** Evidência forte o bastante para não gastar chamada de IA. */
const confiavel = (h: Habito) => h.unanime && h.vezes >= 2;

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    // Aceita tanto uma única descrição quanto um array (batch)
    const body = await req.json();
    const descricoes: string[] = Array.isArray(body.descricoes)
      ? body.descricoes
      : [body.descricao];
    const { historico, categorias, metodos } = body;

    if (!descricoes.length || !descricoes[0]) {
      return NextResponse.json({ error: 'Descrição obrigatória' }, { status: 400 });
    }

    const listaCategorias = categorias as { id: string; nome: string }[];
    const catList = listaCategorias.map(c => `${c.id}|${c.nome}`).join('\n');

    // Memória: o que o usuário já categorizou, por descrição normalizada.
    // Serve para resolver localmente e, no resto, mostrar o hábito à IA.
    const habito = mapaHabitos(
      (historico ?? []) as HistoricoEntrada[],
      listaCategorias,
    );

    // Hábito forte resolve local e não vai para a IA — mais barato e mais fiel.
    const resolvidas: { i: number; categoria_id: string }[] = [];
    const pendentes: { i: number; descricao: string }[] = [];
    descricoes.forEach((d, i) => {
      const h = habito.get(normalizar(d));
      if (h && confiavel(h)) resolvidas.push({ i, categoria_id: h.categoria_id });
      else pendentes.push({ i, descricao: d });
    });

    // Sem chave de IA (ela é opcional), fica só o que o histórico resolveu.
    const { apiKey, baseUrl, model } = await getAIConfig();
    if (pendentes.length === 0 || !apiKey) {
      return NextResponse.json({ sugestoes: resolvidas });
    }

    const histList = [...habito.entries()]
      .slice(0, 40)
      .map(([chave, h]) => `"${chave}" → ${listaCategorias.find(c => c.id === h.categoria_id)?.nome ?? ''}`)
      .join('\n');

    // Prompt com índice numérico → matching por índice, sem ambiguidade de texto
    const transacoesStr = pendentes.map(p => `${p.i}: "${p.descricao}"`).join('\n');

    const prompt = `Categorize as transações abaixo. Para cada uma, escolha o categoria_id EXATO da lista de CATEGORIAS.

CATEGORIAS (categoria_id|nome):
${catList}

COMO O USUÁRIO JÁ CATEGORIZOU (siga esses hábitos quando a descrição for parecida):
${histList || '(sem histórico)'}

TRANSAÇÕES (índice: descrição):
${transacoesStr}

Retorne APENAS um array JSON sem markdown, onde cada objeto tem "i" (índice da transação) e "categoria_id" (id exato da lista):
[{"i":0,"categoria_id":"uuid-aqui"},{"i":1,"categoria_id":"uuid-aqui"}]`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model,
        max_tokens: limiteResposta(model, Math.max(1024, descricoes.length * 120)),
        temperature: 0,
        messages: [
          {
            role: 'system',
            content: 'Você categoriza transações financeiras. Responda SOMENTE com array JSON válido, sem texto adicional.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      let errBody = '';
      try { errBody = await response.text(); } catch { /* ignore */ }
      console.error('[suggest] Erro API IA:', response.status, errBody.slice(0, 300));
      return NextResponse.json(
        { error: `Erro ${response.status} da API de IA`, detail: errBody.slice(0, 500) },
        { status: 502 }
      );
    }

    const data = await response.json();
    const content = (data.choices?.[0]?.message?.content ?? '').trim();

    if (!content) {
      console.error('[suggest] Resposta vazia. data:', JSON.stringify(data).slice(0, 200));
      return NextResponse.json({ error: 'Resposta vazia da IA' }, { status: 502 });
    }

    const parsed = extrairJson(content);
    if (!parsed) {
      console.error('[suggest] JSON inválido. Content:', content.slice(0, 500));
      // Retorna o conteúdo bruto para facilitar diagnóstico
      return NextResponse.json(
        { error: 'Resposta inválida da IA', rawContent: content.slice(0, 800) },
        { status: 502 }
      );
    }

    // Sempre retorna { sugestoes: [{i, categoria_id}] } — memória primeiro, IA no resto.
    const daIA = Array.isArray(parsed)
      ? parsed
      : [{ i: pendentes[0].i, categoria_id: (parsed as Record<string, unknown>).categoria_id }];

    // Só ids de categoria que existem e índices que foram perguntados: o resto é invenção.
    const idsValidos = new Set(listaCategorias.map(c => c.id));
    const indicesPedidos = new Set(pendentes.map(p => p.i));
    const confiaveis = (daIA as { i?: unknown; categoria_id?: unknown }[]).filter(s =>
      s && indicesPedidos.has(Number(s.i)) && idsValidos.has(String(s.categoria_id)))
      .map(s => ({ i: Number(s.i), categoria_id: String(s.categoria_id) }));

    return NextResponse.json({ sugestoes: [...resolvidas, ...confiaveis] });
  } catch (err) {
    console.error('[suggest] Erro interno:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
