// Migração da versão antiga: libera o cache do jogo anterior e remove seu
// service worker. Os dados e recordes em localStorage não são apagados.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith('backrooms-terror-')).map(name => caches.delete(name)));
  await self.clients.claim();
  await self.registration.unregister();
})()));
