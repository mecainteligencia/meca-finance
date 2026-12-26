import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { requireAuth } from '@/lib/api-auth';
import { FERRAMENTAS, ErroFerramenta } from '@/lib/mcp-ferramentas';

// Conector MCP: o Claude, o ChatGPT ou outra IA compatível consultam e lançam no
// Financeiro. Protocolo MCP por HTTP, sem estado: cada POST é uma mensagem JSON-RPC
// e a resposta volta em JSON. O login é o OAuth do Supabase (README > Conector).

const VERSOES = ['2025-11-25', '2025-06-18', '2025-03-26'];

type Mensagem = { jsonrpc: '2.0'; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const resposta = (id: Mensagem['id'], result: unknown) => NextResponse.json({ jsonrpc: '2.0', id, result });
const erro = (id: Mensagem['id'], code: number, message: string, status = 200) =>
  NextResponse.json({ jsonrpc: '2.0', id: id ?? null, error: { code, message } }, { status });

export async function POST(req: NextRequest) {
  // Sem login válido: o 401 aponta onde a IA descobre como pedir o login (RFC 9728).
  const auth = await requireAuth(req);
  if ('error' in auth) {
    return NextResponse.json({ error: 'invalid_token' }, {
      status: 401,
      headers: { 'WWW-Authenticate': `Bearer resource_metadata="${req.nextUrl.origin}/.well-known/oauth-protected-resource/api/mcp"` },
    });
  }

  let msg: Mensagem;
  try {
    msg = await req.json();
  } catch {
    return erro(null, -32700, 'JSON inválido', 400);
  }
  if (Array.isArray(msg) || msg?.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return erro(null, -32600, 'Mensagem JSON-RPC inválida', 400);
  }
  // Notificação (sem id): nada a responder.
  if (msg.id === undefined) return new NextResponse(null, { status: 202 });

  switch (msg.method) {
    case 'initialize': {
      const pedida = String(msg.params?.protocolVersion ?? '');
      return resposta(msg.id, {
        protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'financeiro', title: 'Financeiro', version: process.env.NEXT_PUBLIC_VERSAO ?? '0' },
        instructions: 'Finanças da família. Valores em reais. Responda só com números que as ferramentas devolveram; nunca estime nem complete um valor. Se uma lista vier marcada como incompleta, busque o resto ou diga que está incompleta. Antes de lançar, use listar_cadastros para usar nomes de conta, categoria e membro que existem. Nunca invente valor, data, conta ou categoria: se faltar algum, pergunte à pessoa. Mostre o que vai lançar e lance só depois de a pessoa confirmar. Se lançou errado, use desfazer_ultimo_lancamento.',
      });
    }
    case 'ping':
      return resposta(msg.id, {});
    case 'tools/list':
      return resposta(msg.id, {
        tools: FERRAMENTAS.map(({ executar: _executar, ...definicao }) => definicao),
      });
    case 'tools/call': {
      const ferramenta = FERRAMENTAS.find(f => f.name === msg.params?.name);
      if (!ferramenta) return erro(msg.id, -32602, `Ferramenta desconhecida: ${String(msg.params?.name)}`);

      // Com o token de quem autorizou o conector, e não a service role: o RLS do
      // banco (incluindo a verificação em duas etapas) vale como dentro do app.
      const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!, {
        auth: { persistSession: false },
        global: { headers: { Authorization: req.headers.get('Authorization')! } },
      });
      try {
        const texto = await ferramenta.executar(db, (msg.params?.arguments ?? {}) as Record<string, unknown>);
        return resposta(msg.id, { content: [{ type: 'text', text: texto }] });
      } catch (e) {
        const texto = e instanceof ErroFerramenta ? e.message : 'Não foi possível concluir agora. Tente de novo.';
        return resposta(msg.id, { content: [{ type: 'text', text: texto }], isError: true });
      }
    }
    default:
      return erro(msg.id, -32601, `Método não suportado: ${msg.method}`);
  }
}

// Sem fluxo de eventos do servidor (SSE): tudo vem na resposta do POST.
export function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: 'POST' } });
}
