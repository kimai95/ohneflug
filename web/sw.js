// Helfer im Hintergrund: zeigt Meldungen an und öffnet beim Antippen die passende Reise. Er speichert keine Seiten.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let n = { title: 'Ohne Flug', body: 'Bei einer gemerkten Reise hat sich etwas geändert.', navigate: '/' };
  try { n = { ...n, ...e.data.json().notification }; } catch { /* ohne Inhalt gilt der Satz oben */ }
  e.waitUntil(self.registration.showNotification(n.title, { body: n.body, tag: n.tag, renotify: Boolean(n.tag), lang: 'de-CH', icon: 'symbol-192.png', data: { weg: n.navigate } }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const ziel = new URL(e.notification.data?.weg ?? '/', self.location.origin);
  const weg = ziel.origin === self.location.origin ? ziel.pathname + ziel.search : '/';
  e.waitUntil((async () => {
    const [offen] = await self.clients.matchAll({ type: 'window' });
    if (!offen) { await self.clients.openWindow(weg); return; }
    await offen.focus().catch(() => {});
    offen.postMessage({ oeffne: weg });
  })());
});
