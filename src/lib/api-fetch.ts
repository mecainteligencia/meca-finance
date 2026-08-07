import { supabase } from './supabase';

/**
 * Wrapper de fetch que inclui automaticamente o token de autenticação
 * do Supabase no header Authorization de todas as chamadas às rotas /api/*.
 */
export async function apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();

  return fetch(url, {
    ...options,
    headers: {
      ...(options.headers ?? {}),
      'Content-Type': 'application/json',
      ...(session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : {}),
    },
  });
}
