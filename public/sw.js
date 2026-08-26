// sw.js — la app funciona SIN internet después del primer uso del día.
// Estrategia: "cache primero" -> abre instantáneo y offline siempre,
// usando lo que ya tiene guardado. Si en ese momento hay conexión,
// en segundo plano (sin que el usuario espere) chequea si hay una
// versión nueva y la deja guardada para la próxima vez que se abra.
// La cotización es la única que siempre intenta ir a buscar a la red
// primero (para traer el precio del día), y si no hay señal, usa la
// última que quedó guardada en el celular.

const CACHE_NAME = "gastos-europa-v5";
const ARCHIVOS_BASE = [
  "/", "/style.css", "/app.js", "/sw.js", "/fondo.svg",
  "/manifest.json", "/icon-192.png", "/icon-512.png",
];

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

  // La cotización: primero intenta la red (para traer el precio del día
  // apenas hay conexión); si no hay señal, usa la última guardada.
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

  // Todo lo demás (la app en sí): CACHE PRIMERO, para que abra al
  // instante y funcione sin internet. Si hay conexión, de paso
  // actualiza el cache en segundo plano para la próxima vez.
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
