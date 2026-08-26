// sw.js — deja la app funcionando sin internet después del primer uso.
// Estrategia: "cache primero, y en segundo plano intenta actualizar".
// Así la app abre instantáneo y offline, y si hay conexión disponible
// va renovando en silencio los archivos (incluida la librería de OCR).

const CACHE_NAME = "gastos-europa-v2";
const ARCHIVOS_BASE = ["/", "/style.css", "/app.js", "/sw.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ARCHIVOS_BASE))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((nombres) =>
      Promise.all(
        nombres
          .filter((n) => n !== CACHE_NAME)
          .map((n) => caches.delete(n))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // La cotización SIEMPRE se pide a la red (para que se actualice sola
  // cuando hay conexión). Si no hay red, el propio app.js ya sabe usar
  // la última guardada en localStorage.
  if (url.pathname === "/api/cotizacion") {
    event.respondWith(
      fetch(event.request).catch(
        () => new Response(JSON.stringify({ error: "sin conexión" }), {
          headers: { "Content-Type": "application/json" },
        })
      )
    );
    return;
  }

  // Todo lo demás (la app en sí y la librería de OCR): cache primero,
  // así abre al instante y sin internet. Si hay red, actualiza el cache
  // en segundo plano para la próxima vez.
  event.respondWith(
    caches.match(event.request).then((cacheada) => {
      const redFetch = fetch(event.request)
        .then((respuesta) => {
          if (respuesta && respuesta.status === 200) {
            const clon = respuesta.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clon));
          }
          return respuesta;
        })
        .catch(() => cacheada);
      return cacheada || redFetch;
    })
  );
});
