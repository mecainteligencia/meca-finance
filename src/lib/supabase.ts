import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// O PostgREST corta cada resposta em 1000 linhas sem avisar. Para consultas que
// precisam do conjunto inteiro, pagina até acabar. Mesmo shape do supabase ({ data, error }).
// A consulta precisa de ordem estável (ex: .order('id')) para as páginas não se sobreporem.
export async function buscarTudo<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<{ data: T[] | null; error: unknown }> {
  const PAGINA = 1000;
  const todas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) return { data: null, error };
    todas.push(...(data ?? []));
    if (!data || data.length < PAGINA) return { data: todas, error: null };
  }
}
