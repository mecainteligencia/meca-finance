import { NextRequest, NextResponse } from 'next/server';

// Metadados do recurso protegido (RFC 9728), servidos em
// /.well-known/oauth-protected-resource pelo rewrite do next.config.
// Dizem à IA que o login do conector é o OAuth do Supabase deste projeto.
export function GET(req: NextRequest) {
  return NextResponse.json({
    resource: `${req.nextUrl.origin}/api/mcp`,
    authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
    bearer_methods_supported: ['header'],
  });
}
