import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders, limiteResposta } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { erroIA404 } from '@/lib/erro-ia';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { apiKey, baseUrl, model } = await getAIConfig();

    if (!apiKey) {
      return NextResponse.json({ ok: false, error: 'Nenhuma chave configurada. Adicione sua chave de API nas Configurações.' }, { status: 200 });
    }

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model,
        // Modelo que pensa gasta o limite pensando: 10 tokens devolviam resposta vazia.
        max_tokens: limiteResposta(model, 1024),
        messages: [{ role: 'user', content: 'Responda apenas: OK' }],
      }),
    });

    if (!response.ok) {
      let errBody = '';
      try { errBody = await response.text(); } catch { /* ignore */ }
      console.error('Erro test-ai:', response.status, errBody);

      let msg = `Erro ${response.status}`;
      if (response.status === 400) msg = `Erro 400 — modelo "${model}" pode não existir ou não suportar este formato. Verifique o nome do modelo.`;
      else if (response.status === 401) msg = 'Erro 401 — Chave de API inválida. Verifique se copiou a chave correta.';
      else if (response.status === 403) msg = 'Erro 403 — Sem permissão. A chave pode não ter acesso a este modelo.';
      else if (response.status === 404) msg = erroIA404(model, errBody);
      else if (response.status === 429) msg = 'Erro 429 — Limite de requisições atingido. Aguarde e tente novamente.';
      else msg = `Erro ${response.status}: ${errBody.slice(0, 200)}`;

      return NextResponse.json({ ok: false, error: msg }, { status: 200 });
    }

    const data = await response.json();
    const texto = (data.choices?.[0]?.message?.content ?? '').trim();
    if (!texto) {
      return NextResponse.json({ ok: false, error: `O modelo "${model}" não respondeu nada. Tente de novo; se repetir, escolha outro modelo.` }, { status: 200 });
    }
    return NextResponse.json({ ok: true, modelo: model, resposta: texto });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro de rede — verifique a Base URL.' },
      { status: 200 }
    );
  }
}
