import { NextRequest, NextResponse } from 'next/server';

// Normalmente o service worker atende o compartilhamento antes de chegar aqui.
// Sem ele ativo (app recém-instalado, cache limpo), ao menos abre a tela de foto
// em vez de um erro 405.
export function POST(req: NextRequest) {
  return NextResponse.redirect(new URL('/importar?tab=imagem', req.url), 303);
}
