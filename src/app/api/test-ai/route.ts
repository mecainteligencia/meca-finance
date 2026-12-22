import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';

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
        max_tokens: 10,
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
      else if (response.status === 404) msg = `Erro 404 — ${errBody.match(/"message":\s*"([^"]+)"/)?.[1] ?? `endpoint ou modelo não encontrado. Verifique a Base URL "${baseUrl}" e o modelo "${model}".`}`;
      else if (response.status === 429) msg = 'Erro 429 — Limite de requisições atingido. Aguarde e tente novamente.';
      else msg = `Erro ${response.status}: ${errBody.slice(0, 200)}`;

      return NextResponse.json({ ok: false, error: msg }, { status: 200 });
    }

    const data = await response.json();
    const texto = data.choices?.[0]?.message?.content ?? '';
    return NextResponse.json({ ok: true, modelo: model, resposta: texto.trim() });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro de rede — verifique a Base URL.' },
      { status: 200 }
    );
  }
}
