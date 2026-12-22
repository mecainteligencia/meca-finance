import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** Recebe do navegador o que a CSP bloquearia e deixa no log da Vercel. */
export async function POST(req: NextRequest) {
  const corpo = (await req.text()).slice(0, 2000);
  console.warn('csp-violacao', corpo);
  return new NextResponse(null, { status: 204 });
}
