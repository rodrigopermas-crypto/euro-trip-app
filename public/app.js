// app.js
// Cámara en vivo: apenas se abre la app, arranca la cámara sola y cada pocos
// segundos analiza lo que está enfocando para detectar un monto en euros y
// mostrar la conversión, sin que el usuario tenga que tocar nada.

const ESTADO = document.getElementById("estado");
const RESULTADO = document.getElementById("conversion-resultado");
const OVERLAY = document.getElementById("overlay");
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const btnCongelar = document.getElementById("btn-congelar");
const btnCerrar = document.getElementById("btn-cerrar");
const btnManual = document.getElementById("btn-manual");
const modalManual = document.getElementById("modal-manual");
const inputManual = document.getElementById("input-manual");
const btnModalOk = document.getElementById("btn-modal-ok");
const btnModalCancelar = document.getElementById("btn-modal-cancelar");

let cotizacion = { eur_uyu: null, usd_uyu: null };
let procesando = false;
let ultimoMontoValido = null;
let congelado = false;
const COTIZ_CACHE_KEY = "ultima_cotizacion_local";
const INTERVALO_LECTURA_MS = 2500; // cada cuánto se analiza un frame nuevo

// ---------- Cotización del BCU ----------
async function cargarCotizacion() {
  try {
    const resp = await fetch("/api/cotizacion");
    const data = await resp.json();
    if (data.error) throw new Error(data.error);
    aplicarCotizacion(data);
    localStorage.setItem(COTIZ_CACHE_KEY, JSON.stringify(data));
  } catch (e) {
    const local = localStorage.getItem(COTIZ_CACHE_KEY);
    if (local) {
      aplicarCotizacion(JSON.parse(local));
    } else {
      document.getElementById("cotiz-eur").textContent = "EUR/UYU: sin datos (necesita wifi)";
    }
  }
}

function aplicarCotizacion(data) {
  cotizacion.eur_uyu = data.eur_uyu;
  cotizacion.usd_uyu = data.usd_uyu;
  document.getElementById("cotiz-eur").textContent = `EUR/UYU: ${data.eur_uyu.toFixed(3)}`;
  document.getElementById("cotiz-usd").textContent = `USD/UYU: ${data.usd_uyu.toFixed(3)}`;
  if (ultimoMontoValido !== null) mostrarConversion(ultimoMontoValido);
}

window.addEventListener("online", cargarCotizacion);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") cargarCotizacion();
});

// ---------- Cámara en vivo ----------
async function iniciarCamara() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: window.innerWidth },
        height: { ideal: window.innerHeight },
      },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    ESTADO.textContent = "Encuadrá el número dentro del recuadro...";
    setInterval(analizarFrame, INTERVALO_LECTURA_MS);
  } catch (e) {
    ESTADO.textContent =
      "No se pudo acceder a la cámara. Revisá los permisos de cámara para esta página en el navegador.";
  }
}

async function analizarFrame() {
  if (congelado) return;
  if (procesando) return;
  if (!video.videoWidth) return;
  procesando = true;

  // Recortamos siempre la misma zona proporcional del video (un poco más
  // generosa que el recuadro que se ve en pantalla, para tolerar pequeños
  // desfasajes de encuadre y que aun así detecte el número).
  const srcX = video.videoWidth * 0.04;
  const srcY = video.videoHeight * 0.32;
  const srcW = video.videoWidth * 0.92;
  const srcH = video.videoHeight * 0.28;

  // Downscale para que el OCR sea rápido, manteniendo buen detalle
  const escalaSalida = Math.min(2, 700 / srcW);
  canvas.width = Math.max(1, Math.round(srcW * escalaSalida));
  canvas.height = Math.max(1, Math.round(srcH * escalaSalida));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, srcX, srcY, srcW, srcH, 0, 0, canvas.width, canvas.height);

  try {
    const { data } = await Tesseract.recognize(canvas, "eng+spa");
    const monto = extraerMontoDelTexto(data.text);
    if (monto !== null) {
      ultimoMontoValido = monto;
      mostrarConversion(monto);
      ESTADO.textContent = "Detectado ✓";
    } else if (ultimoMontoValido === null) {
      ESTADO.textContent = "Encuadrá el número dentro del recuadro...";
    }
  } catch (e) {
    // silencioso: seguimos intentando en el próximo frame
  } finally {
    procesando = false;
  }
}

function extraerMontoDelTexto(texto) {
  const lineas = texto.split("\n");
  const numeroRegex = /(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})|\d+[.,]\d{2})/g;

  const candidatosTotal = [];
  const candidatosTodos = [];

  for (const linea of lineas) {
    const matches = linea.match(numeroRegex);
    if (!matches) continue;
    for (const m of matches) {
      const valor = normalizarNumero(m);
      if (isNaN(valor) || valor <= 0) continue;
      candidatosTodos.push(valor);
      if (/total/i.test(linea)) candidatosTotal.push(valor);
    }
  }

  if (candidatosTotal.length > 0) return Math.max(...candidatosTotal);
  if (candidatosTodos.length > 0) return Math.max(...candidatosTodos);
  return null;
}

function normalizarNumero(str) {
  let s = str.trim();
  if (s.includes(",") && s.includes(".")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  return parseFloat(s);
}

function mostrarConversion(eur) {
  const etiqueta = congelado ? `<div class="etiqueta-congelado">📷 Foto guardada</div>` : "";
  if (!cotizacion.eur_uyu) {
    RESULTADO.innerHTML = `${etiqueta}<div class="resultado-linea">€${eur.toFixed(2)} detectado — esperando cotización...</div>`;
    return;
  }
  const uyu = eur * cotizacion.eur_uyu;
  const usd = cotizacion.usd_uyu ? uyu / cotizacion.usd_uyu : null;
  RESULTADO.innerHTML = `
    ${etiqueta}
    <div class="resultado-linea">€${eur.toFixed(2)} equivale a:</div>
    <div class="resultado-monto">$ ${uyu.toFixed(2)} UYU</div>
    ${usd !== null ? `<div class="resultado-monto secundario">US$ ${usd.toFixed(2)}</div>` : ""}
  `;
}

// ---------- Botón de foto (congelar) y botón de cerrar ----------
btnCongelar.addEventListener("click", () => {
  if (ultimoMontoValido === null) {
    ESTADO.textContent = "Todavía no detecté ningún número. Apuntá un poco más y esperá unos segundos.";
    return;
  }
  congelado = true;
  OVERLAY.classList.add("congelado");
  btnCongelar.classList.add("oculto");
  btnCerrar.classList.add("visible");
  ESTADO.textContent = "";
  mostrarConversion(ultimoMontoValido);
});

btnCerrar.addEventListener("click", () => {
  congelado = false;
  ultimoMontoValido = null;
  OVERLAY.classList.remove("congelado");
  btnCongelar.classList.remove("oculto");
  btnCerrar.classList.remove("visible");
  RESULTADO.innerHTML = "";
  ESTADO.textContent = "Encuadrá el número dentro del recuadro...";
});

// ---------- Entrada manual (por si la cámara no lo detecta) ----------
btnManual.addEventListener("click", () => {
  inputManual.value = "";
  modalManual.classList.remove("oculto");
  setTimeout(() => inputManual.focus(), 50);
});

btnModalCancelar.addEventListener("click", () => {
  modalManual.classList.add("oculto");
});

function confirmarMontoManual() {
  const eur = parseFloat(inputManual.value);
  if (isNaN(eur) || eur <= 0) {
    inputManual.focus();
    return;
  }
  modalManual.classList.add("oculto");
  ultimoMontoValido = eur;
  congelado = true;
  OVERLAY.classList.add("congelado");
  btnCongelar.classList.add("oculto");
  btnCerrar.classList.add("visible");
  ESTADO.textContent = "";
  mostrarConversion(eur);
}

btnModalOk.addEventListener("click", confirmarMontoManual);
inputManual.addEventListener("keydown", (e) => {
  if (e.key === "Enter") confirmarMontoManual();
});

// ---------- Service worker (permite abrir la app sin internet) ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // si falla el registro, la app sigue funcionando igual, solo que
      // sin el modo offline
    });
  });
}

// ---------- Inicio ----------
cargarCotizacion();
iniciarCamara();
