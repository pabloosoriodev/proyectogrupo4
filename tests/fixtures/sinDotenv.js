'use strict';

/**
 * Se carga con `NODE_OPTIONS=--require` en el proceso hijo de `npm run scrape:local`: hace que
 * `require('dotenv').config()` no lea ningún `.env`. Así el proceso solo ve las variables que la
 * prueba le entrega y el resultado no depende del `.env` del usuario (por ejemplo, una variable
 * que la prueba quitó a propósito no reaparece).
 */

try {
  const dotenv = require('dotenv');
  const sinArchivo = () => ({ parsed: {} });
  dotenv.config = sinArchivo;
  dotenv.configDotenv = sinArchivo;
} catch {
  // Si dotenv no está instalado, no hay nada que desactivar.
}
