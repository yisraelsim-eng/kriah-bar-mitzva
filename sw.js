// מוסיף לתשובות את הכותרות שדפדפנים דורשים כדי להריץ חישוב בכמה ליבות במקביל (GitHub Pages לא שולח אותן).
// בלי זה המודל המקומי עובד, אבל לאט פי שלושה. לא שומר כאן כלום.
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const { request: q } = e;
  if (new URL(q.url).origin !== location.origin || (q.cache === 'only-if-cached' && q.mode !== 'same-origin')) return;
  e.respondWith(fetch(q).then(r => {
    if (!r.status || r.type === 'opaque' || r.type === 'opaqueredirect') return r;
    const h = new Headers(r.headers);
    h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response([101, 204, 205, 304].includes(r.status) ? null : r.body, { status: r.status, statusText: r.statusText, headers: h });
  }));
});
