// sw.js — versión "red primero": mientras haya internet, SIEMPRE se usa la
// versión más nueva de la app (nada de quedarse pegado con una vieja).
// Si no hay internet, ahí sí usa lo último que se guardó en el celular.
// Esto es más simple y confiable que "cache primero" para una app que se
// sigue actualizando durante el viaje.

const CACHE_NAME = "gastos-europa-v3";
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
      Promise.all(nombres.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // La cotización siempre a la red; si falla, que la maneje app.js con localStorage.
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

  // Todo lo demás: RED PRIMERO. Si hay internet, siempre trae la versión
  // más nueva y de paso actualiza el cache. Si no hay internet, usa lo
  // último guardado.
  event.respondWith(
    fetch(event.request)
      .then((respuesta) => {
        if (respuesta && respuesta.status === 200) {
          const clon = respuesta.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clon));
        }
        return respuesta;
      })
      .catch(() => caches.match(event.request))
  );
});
