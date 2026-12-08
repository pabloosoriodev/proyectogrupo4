'use strict';

/**
 * Se carga con `NODE_OPTIONS=--require` en el proceso del script de despliegue: hace que
 * `process.version` y `process.versions.node` valgan `FAKE_NODE`. Así la puerta de la versión de
 * Node (G4) se prueba igual si el script lee `process.version` o ejecuta `node -v`, y el resto de
 * los casos no depende del Node con el que se corran las pruebas.
 */

if (process.env.FAKE_NODE) {
  const version = process.env.FAKE_NODE;
  Object.defineProperty(process, 'version', { value: version, configurable: true });
  Object.defineProperty(process, 'versions', {
    value: { ...process.versions, node: version.replace(/^v/, '') },
    configurable: true,
  });
}
