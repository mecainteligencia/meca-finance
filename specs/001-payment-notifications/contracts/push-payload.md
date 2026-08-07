# Contrato do Payload Push

Enviado pelo servidor (`web-push`) e lido pelo handler `push` do `public/sw.js`.

## Payload (JSON string no push)

```json
{
  "title": "Conta vence hoje",
  "body": "Aluguel · R$ 1.500,00\nInternet · R$ 120,00",
  "tag": "pagamentos-hoje-2026-07-03",
  "url": "/pagamentos",
  "tipo": "hoje"
}
```

| Campo | Uso |
|-------|-----|
| `title` | `"Conta vence hoje"` (tipo=hoje) ou `"Conta vence amanhã"` (tipo=amanha). Plural se >1. |
| `body` | Lista das contas: `descrição · valor`, uma por linha (agrupado, FR-008). Trunca em N itens + "e mais X". |
| `tag` | Colapsa notificações do mesmo gatilho/dia (evita empilhar duplicatas na bandeja). |
| `url` | Destino ao tocar (FR-003) — `/pagamentos`. |
| `tipo` | Diagnóstico. |

## Handler no service worker (`sw.js`)

```js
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
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const open = wins.find((w) => w.url.includes(url));
      if (open) return open.focus();
      return clients.openWindow(url);
    })
  );
});
```

> O `sw.js` atual já trata `install`/`activate`/`fetch`. Estes dois listeners são **adicionados**, sem remover os existentes.
