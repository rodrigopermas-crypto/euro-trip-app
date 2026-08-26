// server.js
// Servidor mínimo (sin dependencias externas, usa fetch nativo de Node 18+)
// - Sirve el frontend estático (carpeta /public)
// - Expone GET /api/cotizacion : devuelve la cotización EUR y USD del BROU,
//   consultando como máximo una vez por día (se cachea en data/cache.json)
//
// Fuente: uy.dolarapi.com, que a su vez toma los datos públicos del BROU
// (https://www.brou.com.uy/web/guest/cotizaciones). Es una API REST en JSON,
// mucho más simple y estable que el webservice SOAP del BCU.

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const CACHE_FILE = path.join(__dirname, "data", "cache.json");

function hoyISO() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

function leerCache() {
  try {
    const raw = fs.readFileSync(CACHE_FILE, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function guardarCache(data) {
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2), "utf8");
}

async function consultarBROU() {
  const [respEur, respUsd] = await Promise.all([
    fetch("https://uy.dolarapi.com/v1/cotizaciones/eur"),
    fetch("https://uy.dolarapi.com/v1/cotizaciones/usd"),
  ]);

  if (!respEur.ok || !respUsd.ok) {
    throw new Error(
      `La API de cotizaciones respondió con error (EUR: ${respEur.status}, USD: ${respUsd.status})`
    );
  }

  const eur = await respEur.json();
  const usd = await respUsd.json();

  if (typeof eur.venta !== "number" || typeof usd.venta !== "number") {
    throw new Error(
      "La respuesta no tiene el formato esperado: " +
        JSON.stringify({ eur, usd })
    );
  }

  return {
    eur_uyu: eur.venta,
    usd_uyu: usd.venta,
    fechaCotizacion: eur.fechaActualizacion || null,
  };
}

async function obtenerCotizacionDelDia() {
  const cache = leerCache();
  const hoy = hoyISO();

  if (cache && cache.fechaConsulta === hoy) {
    return cache;
  }

  try {
    const datos = await consultarBROU();
    const nuevoCache = {
      fechaConsulta: hoy,
      eur_uyu: datos.eur_uyu,
      usd_uyu: datos.usd_uyu,
      fechaCotizacion: datos.fechaCotizacion,
    };
    guardarCache(nuevoCache);
    return nuevoCache;
  } catch (e) {
    // Si falla la consulta y hay cache vieja, mejor devolver la vieja
    // (con aviso) antes que romper la app en medio del viaje.
    if (cache) {
      return { ...cache, aviso: "No se pudo actualizar hoy, mostrando última cotización guardada." };
    }
    throw e;
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const server = http.createServer(async (req, res) => {
  if (req.url === "/api/cotizacion") {
    try {
      const data = await obtenerCotizacionDelDia();
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(data));
    } catch (e) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // Servir archivos estáticos de /public
  let filePath = req.url === "/" ? "/index.html" : req.url;
  filePath = path.join(__dirname, "public", filePath.split("?")[0]);

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end("No encontrado");
      return;
    }
    const ext = path.extname(filePath);
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      // Nunca cachear a nivel HTTP: el navegador siempre tiene que pedir
      // la versión más nueva. La caché "offline" la maneja el service
      // worker por separado, esto es solo para evitar confusiones al
      // actualizar la app durante las pruebas.
      "Cache-Control": "no-cache, no-store, must-revalidate",
    };
    res.writeHead(200, headers);
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
