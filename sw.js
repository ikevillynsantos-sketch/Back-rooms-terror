// Backrooms Terror — service worker do aplicativo instalado.
// Guarda o jogo no aparelho para abrir rápido (e a tela de carregamento
// com o logo aparecer na hora), sem guardar nada do multiplayer.
//
// v3: a tela do jogo (index.html, jogo.js, jogo.css) agora busca a
// versão NOVA na rede primeiro, com espera curta. Antes era o
// contrário (entregava a guardada e atualizava por trás): depois de
// atualizar o site, o celular continuava abrindo a versão velha —
// botões que não funcionavam, logo gigante deitado sem botão nenhum.
// Se o servidor gratuito estiver dormindo e demorar, cai para a
// versão guardada em 3 segundos, para o app não ficar só no logo.
const CACHE = "backrooms-terror-v3";
const ESSENCIAIS = [
  "./",
  "./index.html",
  "./jogo.js",
  "./jogo.css",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./logo-quadrado.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ESSENCIAIS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// Rede primeiro, com espera máxima: versão nova na hora quando o
// servidor está acordado; versão guardada quando ele está dormindo
// ou sem internet. A resposta nova sempre atualiza o guardado.
function redePrimeiro(req, chaveCache) {
  return caches.open(CACHE).then((cache) =>
    new Promise((resolve) => {
      let entregue = false;
      const entregar = (res) => {
        if (!entregue && res) {
          entregue = true;
          resolve(res);
        }
      };
      const daRede = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(chaveCache || req, res.clone());
          return res;
        })
        .catch(() => null);
      // Espera curta pela rede; demorou (servidor dormindo), entrega
      // o guardado e a rede continua atualizando por trás.
      const espera = new Promise((r) => setTimeout(() => r(null), 3000));
      Promise.race([daRede, espera]).then((res) => {
        if (res) entregar(res);
        else cache.match(chaveCache || req).then((guardado) => {
          if (guardado) entregar(guardado);
          else daRede.then(entregar);
        });
      });
    }),
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // multiplayer/chat nunca vai para o cache
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/actions") || url.pathname.endsWith("/healthz")) return;

  // Abrir o jogo e os arquivos da tela: versão nova primeiro.
  if (
    req.mode === "navigate" ||
    url.pathname.endsWith("/index.html") ||
    url.pathname.endsWith("/jogo.js") ||
    url.pathname.endsWith("/jogo.css")
  ) {
    event.respondWith(
      redePrimeiro(req, req.mode === "navigate" ? "./index.html" : req),
    );
    return;
  }

  // Modelos, áudios e ícones: entrega o guardado na hora e atualiza
  // por trás (são grandes e quase nunca mudam).
  event.respondWith(
    caches.match(req).then((guardado) => {
      const daRede = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copia = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copia));
          }
          return res;
        })
        .catch(() => guardado);
      return guardado || daRede;
    }),
  );
});
