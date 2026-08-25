# Conversor de tickets Europa (BCU) — cámara en vivo

Abrís la app, se prende la cámara sola y apuntás al ticket: la conversión a
**UYU** y **USD** aparece en pantalla automáticamente, sin tocar nada. La
cotización del BCU se pide una sola vez por día (se cachea), y se actualiza
sola apenas el celular detecta wifi/datos.

## Cómo funciona

- **Frontend** (`/public`): apenas se abre, pide permiso de cámara y arranca
  a analizar la imagen cada ~2,5 segundos en busca de un monto (prioriza
  líneas con la palabra "TOTAL"). Apenas detecta un número, lo muestra
  convertido en el momento, superpuesto sobre la imagen de la cámara en vivo.
  No hay botones ni campos que tocar — mientras la cámara sigue enfocando, el
  resultado se va actualizando solo cada vez que logra leer un monto nuevo.
- **Backend** (`server.js`): servidor Node chiquito que consulta el webservice
  del BCU (`cotizaciones.bcu.gub.uy`) **una vez por día** y cachea el
  resultado en `data/cache.json`. El frontend le pide la cotización a este
  backend al abrir la app; si no hay conexión, usa la última que quedó
  guardada en ese celular y reintenta sola apenas detecta conexión de nuevo.

## Uso de internet: solo hace falta para actualizar

- **Primera vez que cada uno abre la app** (o cuando vos la actualices y
  redespliegues): necesita internet, para descargar la app y quedar
  guardada en el celular (service worker).
- **Después de esa primera vez**: la app abre y funciona 100% offline —
  cámara, lectura del ticket y conversión — usando la última cotización
  guardada en ese celular.
- **Cada vez que el celular detecta wifi o datos** (evento `online` del
  navegador, o simplemente al volver a abrir la app con conexión): pide
  sola la cotización actualizada del BCU en segundo plano, sin que nadie
  toque nada. Si el BCU no tiene una consulta nueva ese día, el backend
  devuelve la que ya tenía cacheada (máximo 1 consulta real al BCU por día).

## ⚠️ Requisito importante: HTTPS

Los navegadores **solo permiten usar la cámara (`getUserMedia`) en sitios con
HTTPS**, salvo en `localhost`. Esto significa:

- Probando en tu compu con `http://localhost:3000` → la cámara va a andar
  bien (localhost es una excepción).
- Una vez desplegada en Render (que da HTTPS de fábrica), va a andar bien
  para todos.
- Si en algún momento la abrís por una IP tipo `http://192.168.x.x:3000`
  (por ejemplo para probarla desde el celular sin desplegar), **la cámara no
  va a funcionar** porque no es HTTPS. Para eso, mejor desplegar directo en
  Render antes de probarla en el celular.

## Cómo correrla

Necesitás tener [Node.js](https://nodejs.org) instalado (versión 18 o superior).

```bash
cd euro-trip-app
npm start
```

Abrí `http://localhost:3000` en el navegador de la compu. Para probarla desde el
celular durante el viaje, lo más práctico es **desplegarla en un hosting
gratuito** (ver abajo) y entrar desde el navegador del celular a esa URL. Después
podés "Agregar a pantalla de inicio" en Chrome/Safari y va a abrir como si fuera
una app.

## ⚠️ Importante sobre la cotización del BCU (léelo antes de viajar)

El BCU no tiene una API REST pública simple: expone un **webservice SOAP**
(`awsbcucotizaciones`). El código en `server.js` arma y parsea ese SOAP a mano,
basado en la documentación oficial y en implementaciones de terceros que
encontré, **pero no lo pude probar en vivo** porque el entorno donde armé esto no
tenía salida de red hacia `cotizaciones.bcu.gub.uy`.

Antes de viajar, probá:

```bash
npm start
curl http://localhost:3000/api/cotizacion
```

- Si te devuelve `{"eur_uyu": ..., "usd_uyu": ..., ...}` → perfecto, andá tranquilo.
- Si te devuelve un `error`, lo más probable es que el nombre de los tags XML
  (`datoscotizaciones`, `TCV`, `Moneda`, `FecCot`) no coincida exactamente con la
  respuesta real. Para debuggear:
  1. Abrí `server.js`, en la función `consultarBCU`, y agregá `console.log(xml)`
     justo después de `const xml = await resp.text();`.
  2. Corré de nuevo y mirá la estructura real del XML que devuelve el BCU.
  3. Ajustá los nombres de tag en `extraerTagsPorBloque` / `extraerValor` para
     que coincidan.
  4. Como referencia alternativa, podés mirar la documentación del BCU acá:
     https://cotizaciones.bcu.gub.uy/wscotizaciones/servlet/awsbcucotizaciones?wsdl
     (ahí se ve la estructura exacta que espera/devuelve el servicio).

Si preferís no lidiar con esto, una alternativa más simple (menos "oficial", pero
sin SOAP) es reemplazar `consultarBCU` por una llamada a algún agregador que ya
publique la cotización del BCU en JSON (por ejemplo DigiCont u otros sitios que
scrapean el BCU), aunque siempre es mejor la fuente oficial.

## Desplegar gratis para usar desde el celular

Opciones simples y gratuitas para que quede accesible por internet:

- **Render.com** (plan free): conectás el repo de GitHub, "New Web Service",
  build command vacío, start command `npm start`.
- **Railway.app**: similar, deploy directo desde GitHub.

Cualquiera de las dos te da una URL pública (ej: `https://tu-app.onrender.com`)
que podés abrir desde el celular y agregar a la pantalla de inicio.

## Notas de uso durante el viaje

- Al abrir la app va a pedir permiso de cámara — hay que aceptarlo (una sola
  vez, el navegador lo recuerda después).
- Funciona mejor con buena luz y el ticket bien plano, sin sombras encima del
  número. Si no lo lee bien, con acercar o enderezar el ticket normalmente
  alcanza para que en el siguiente análisis lo detecte.
- El análisis corre cada ~2,5 segundos (no en cada frame) para no recalentar
  el celular ni gastar batería de más.
- La cotización se refresca sola una vez por día. Si el BCU no publicó
  cotización ese día (findes/feriados), el backend retrocede automáticamente
  hasta 5 días buscando la última disponible.
- **Sin wifi:** usa la última cotización guardada en ese celular, y la
  actualiza sola apenas detecta conexión de nuevo.
