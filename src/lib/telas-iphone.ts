// Tamanhos de tela dos iPhones (largura × altura em pontos CSS, densidade). O iOS só
// usa a tela de abertura (apple-touch-startup-image) cujo tamanho bate exatamente
// com o do aparelho; sem nenhuma, ele mostra branco até a página carregar.
export const TELAS_IPHONE: [number, number, number][] = [
  [440, 956, 3], // 16 Pro Max, 17 Pro Max
  [402, 874, 3], // 16 Pro, 17, 17 Pro
  [420, 912, 3], // Air
  [430, 932, 3], // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [428, 926, 3], // 12 Pro Max, 13 Pro Max, 14 Plus
  [390, 844, 3], // 12, 13, 14, 16e
  [375, 812, 3], // X, XS, 11 Pro, 12 mini, 13 mini
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [414, 736, 3], // 6s Plus, 7 Plus, 8 Plus
  [375, 667, 2], // 6s, 7, 8, SE 2ª e 3ª geração
];
