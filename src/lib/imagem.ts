function lerDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * Lê a imagem e devolve um PNG 512x512 com corte quadrado centralizado.
 * O ícone do PWA é sempre quadrado: uma foto vertical entregue inteira ganha
 * barras brancas na tela inicial do celular. Cortar aqui (e não só exibir com
 * object-cover) é o que resolve, porque o sistema operacional usa o bitmap salvo.
 * PNG e não JPEG porque o Chrome só aceita PNG, SVG ou WebP como ícone de
 * instalação — com JPEG ele nem oferece instalar o app.
 */
export async function fileParaIconeQuadrado(file: File): Promise<{ base64: string; mimeType: string }> {
  const img = await carregarImagem(await lerDataUrl(file));
  const lado = Math.min(img.width, img.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('sem contexto 2d');
  ctx.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 512, 512);
  return { base64: canvas.toDataURL('image/png').split(',')[1] ?? '', mimeType: 'image/png' };
}

/**
 * Lê a imagem e a normaliza para JPEG redimensionado (máx. 1600px) via canvas.
 * Resolve fotos de celular em HEIC (iPhone) e reduz o tamanho do envio — uma foto
 * de aparelho passa a caber no limite de corpo de requisição da serverless (~4,5 MB
 * na Vercel), evitando falhas antes mesmo de chegar ao modelo. Em caso de falha na
 * normalização (ex.: HEIC sem suporte no browser), envia o arquivo original.
 * Só roda no client (usa canvas/Image).
 */
export async function fileParaBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  const dataUrl = await lerDataUrl(file);
  try {
    const img = await carregarImagem(dataUrl);
    const maxDim = 1600;
    let { width, height } = img;
    if (Math.max(width, height) > maxDim) {
      const escala = maxDim / Math.max(width, height);
      width = Math.round(width * escala);
      height = Math.round(height * escala);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('sem contexto 2d');
    ctx.drawImage(img, 0, 0, width, height);
    const jpeg = canvas.toDataURL('image/jpeg', 0.85);
    return { base64: jpeg.split(',')[1] ?? '', mimeType: 'image/jpeg' };
  } catch {
    return { base64: dataUrl.split(',')[1] ?? '', mimeType: file.type || 'image/jpeg' };
  }
}
