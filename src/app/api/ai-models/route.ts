import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';

/** Modelos que o provedor salvo libera para a chave salva (GET /models, padrão OpenAI que Google e OpenRouter seguem). */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const { apiKey, baseUrl } = await getAIConfig();
  if (!apiKey) return NextResponse.json({ modelos: [] });

  const res = await fetch(`${baseUrl}/models`, { headers: buildAIHeaders(apiKey, baseUrl) }).catch(() => null);
  if (!res?.ok) return NextResponse.json({ modelos: [] });

  const { data } = await res.json();
  // O Google devolve "models/gemini-..."; o chat aceita sem o prefixo.
  // Tira o que não conversa por texto (voz, geração de imagem/vídeo, embeddings, agentes).
  const modelos = ((data ?? []) as { id: string }[])
    .map((m) => m.id.replace(/^models\//, ''))
    .filter((id) => !/tts|audio|image|embed|computer-use|research|antigravity|aqa|live|veo|imagen|lyria|robotics/i.test(id))
    .sort();
  return NextResponse.json({ modelos });
}
