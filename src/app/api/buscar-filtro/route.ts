import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders, limiteResposta } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { extrairJson } from '@/lib/extrair-json';

interface Lista { id: string; nome: string }

/** Filtro aplicado sobre as transações já carregadas na tela. */
export interface FiltroBusca {
  tipo?: 'saidas' | 'entradas';
  categoria_id?: string | null;
  metodo_pagamento_id?: string | null;
  forma?: 'a_vista' | 'cartao_credito';
  criado_por?: string | null;
  descricaoContem?: string | null;
  valorMin?: number | null;
  valorMax?: number | null;
}

function acharId(lista: Lista[], nome: string | null | undefined): string | null {
  if (!nome) return null;
  const alvo = nome.trim().toLowerCase();
  if (!alvo) return null;
  return lista.find(l => l.nome.toLowerCase() === alvo)?.id
    ?? lista.find(l => l.nome.toLowerCase().includes(alvo) || alvo.includes(l.nome.toLowerCase()))?.id
    ?? null;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { pergunta, categorias, metodos, membros }: {
      pergunta: string;
      categorias: Lista[];
      metodos: Lista[];
      membros: string[];
    } = await req.json();

    if (!pergunta?.trim()) {
      return NextResponse.json({ error: 'Pergunta obrigatória' }, { status: 400 });
    }

    const { apiKey, baseUrl, model } = await getAIConfig();
    if (!apiKey) {
      return NextResponse.json({ error: 'Chave de IA não configurada.' }, { status: 503 });
    }

    const prompt = `Traduza a busca do usuário em um filtro JSON sobre a tabela de transações do mês.

CATEGORIAS: ${categorias.map(c => c.nome).join(', ') || '(nenhuma)'}
MÉTODOS DE PAGAMENTO: ${metodos.map(m => m.nome).join(', ') || '(nenhum)'}
MEMBROS: ${membros.join(', ') || '(nenhum)'}

BUSCA: "${pergunta}"

Responda SOMENTE com JSON, usando apenas os campos necessários (omita o resto):
{"tipo":"saidas"|"entradas","categoria":"<nome exato da lista>","metodo":"<nome exato da lista>","forma":"a_vista"|"cartao_credito","criado_por":"<nome exato da lista>","descricaoContem":"<trecho do texto da descrição>","valorMin":<número>,"valorMax":<número>}

Regras:
- Use nomes EXATOS das listas. Se não houver correspondência, omita o campo.
- "gastos", "despesas", "gastei" → tipo "saidas". "recebi", "entradas" → "entradas".
- "no cartão" → forma "cartao_credito". "no débito/pix/dinheiro" → forma "a_vista".
- "acima de X" → valorMin. "abaixo de/até X" → valorMax. Sempre em valor absoluto positivo.
- descricaoContem só quando o usuário citar uma palavra que estaria no texto do lançamento.`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model,
        max_tokens: limiteResposta(model, 2000),
        temperature: 0,
        messages: [
          { role: 'system', content: 'Você traduz buscas em linguagem natural para filtros JSON. Responda APENAS com JSON válido.' },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'Falha na API de IA' }, { status: 502 });
    }

    const data = await response.json();
    const bruto = extrairJson<{
      tipo?: string; categoria?: string; metodo?: string; forma?: string;
      criado_por?: string; descricaoContem?: string; valorMin?: number; valorMax?: number;
    }>(data.choices?.[0]?.message?.content ?? '');

    if (!bruto) {
      return NextResponse.json({ error: 'Não entendi a busca. Tente de outro jeito.' }, { status: 422 });
    }

    const filtro: FiltroBusca = {
      tipo: bruto.tipo === 'saidas' || bruto.tipo === 'entradas' ? bruto.tipo : undefined,
      categoria_id: acharId(categorias, bruto.categoria),
      metodo_pagamento_id: acharId(metodos, bruto.metodo),
      forma: bruto.forma === 'a_vista' || bruto.forma === 'cartao_credito' ? bruto.forma : undefined,
      criado_por: membros.find(m => m.toLowerCase() === bruto.criado_por?.trim().toLowerCase()) ?? null,
      descricaoContem: bruto.descricaoContem?.trim() || null,
      valorMin: Number.isFinite(Number(bruto.valorMin)) ? Math.abs(Number(bruto.valorMin)) : null,
      valorMax: Number.isFinite(Number(bruto.valorMax)) ? Math.abs(Number(bruto.valorMax)) : null,
    };

    // Filtro sem nenhuma restrição não filtra nada: seria uma busca que "funciona"
    // mostrando a tabela inteira. Melhor dizer que não entendeu.
    const temRestricao = Object.values(filtro).some(v => v !== null && v !== undefined);
    if (!temRestricao) {
      return NextResponse.json(
        { error: 'Não entendi a busca. Tente citar uma categoria, um valor ou uma palavra do lançamento.' },
        { status: 422 },
      );
    }

    return NextResponse.json({ filtro });
  } catch (err) {
    console.error('Erro buscar-filtro:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
