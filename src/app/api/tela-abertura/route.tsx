import { ImageResponse } from 'next/og';
import { TELAS_IPHONE } from '@/lib/telas-iphone';

// Tela de abertura do app instalado no iPhone: preto liso, a mesma cor com que a
// intro começa (html.intro-ios em globals.css), para não haver troca de cor.
export function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const w = Number(p.get('w')), h = Number(p.get('h'));
  if (!TELAS_IPHONE.some(([cw, ch, d]) => cw * d === w && ch * d === h)) {
    return new Response(null, { status: 404 });
  }
  return new ImageResponse(<div style={{ width: '100%', height: '100%', background: '#000' }} />, {
    width: w,
    height: h,
    headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}
