// v2: a v1 guardava toda requisição e crescia sem limite; trocar o nome apaga ela.
const CACHE_NAME = 'financeiro-od-v2';
// Guarda a imagem recebida pelo "Compartilhar" do celular até a tela de importação ler.
const CACHE_COMPARTILHADO = 'compartilhado';
const STATIC_ASSETS = ['/dashboard'];

self.addEventListener('install', (event) => {
  // Cache best-effort: um asset que falhe não pode impedir a ativação do SW
  // (senão navigator.serviceWorker.ready nunca resolve e o push trava).
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(STATIC_ASSETS.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME && key !== CACHE_COMPARTILHADO).map((key) => caches.delete(key)))
    ),
    // A página começa a baixar enquanto o SW ainda está acordando, em vez de esperar por ele.
    self.registration.navigationPreload?.enable(),
  ]));
  self.clients.claim();
});

// Destino do share_target do manifest: o app do banco manda o comprovante por POST.
// A imagem fica no cache e a tela de importação por foto a busca (?compartilhado=1).
async function receberCompartilhado(request) {
  try {
    const form = await request.formData();
    const arquivo = form.get('comprovante');
    if (arquivo && typeof arquivo !== 'string') {
      const cache = await caches.open(CACHE_COMPARTILHADO);
      await cache.put('/compartilhado/arquivo', new Response(arquivo, {
        headers: { 'Content-Type': arquivo.type || 'image/jpeg', 'X-Nome': encodeURIComponent(arquivo.name || 'comprovante') },
      }));
      return Response.redirect('/importar?tab=imagem&compartilhado=1', 303);
    }
  } catch (e) {
    // cai no redirecionamento simples abaixo
  }
  return Response.redirect('/importar?tab=imagem', 303);
}

self.addEventListener('fetch', (event) => {
  if (event.request.method === 'POST' && new URL(event.request.url).pathname === '/compartilhar') {
    event.respondWith(receberCompartilhado(event.request));
    return;
  }
  // Só a abertura de página passa por aqui, com cópia de reserva para abrir sem
  // internet. JS, CSS e os dados de cada tela ficam com o cache do navegador: os
  // arquivos do Next já vêm marcados como permanentes, e guardar cada resposta de
  // novo aqui só gastava disco e tempo a cada troca de tela.
  if (event.request.mode !== 'navigate') return;
  event.respondWith((async () => {
    try {
      const resposta = (await event.preloadResponse) || (await fetch(event.request));
      if (resposta.ok) {
        const copia = resposta.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copia));
      }
      return resposta;
    } catch {
      return (await caches.match(event.request)) || (await caches.match('/dashboard')) || Response.error();
    }
  })());
});

self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || 'Financeiro OD', {
      body: data.body || '',
      tag: data.tag,
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-192x192.png',
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => w.url.includes(url));
      if (open) return open.focus();
      return self.clients.openWindow(url);
    })
  );
});
