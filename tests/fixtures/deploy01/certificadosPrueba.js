'use strict';

/**
 * Certificados de PRUEBA de DEPLOY-01, sección I (decisión 21), generados por el TESTER con
 * `tests/fixtures/deploy01/tls/regenerar.sh`. No tienen nada que ver con AWS ni con RDS, y sus
 * claves privadas solo se usan en estas pruebas.
 *
 *   caA          CA "configurada" (se pasa en DB_SSL_CA_PATH)
 *   caB          CA "ajena"
 *   servidorA    certificado del servidor firmado por la CA A (127.0.0.1 y localhost)
 *   servidorB    certificado del servidor firmado por la CA B (127.0.0.1 y localhost)
 */

const fs = require('fs');
const path = require('path');

const CARPETA = path.join(__dirname, 'tls');

const RUTAS = Object.freeze({
  caA: path.join(CARPETA, 'ca-a.pem'),
  caB: path.join(CARPETA, 'ca-b.pem'),
  servidorA: Object.freeze({
    certificado: path.join(CARPETA, 'servidor-a.pem'),
    clave: path.join(CARPETA, 'servidor-a.key.pem'),
  }),
  servidorB: Object.freeze({
    certificado: path.join(CARPETA, 'servidor-b.pem'),
    clave: path.join(CARPETA, 'servidor-b.key.pem'),
  }),
});

/** `{certificado, clave}` en PEM, listo para `iniciarPostgresTlsFalso`. */
function servidor(nombre) {
  const rutas = RUTAS[nombre];
  return {
    certificado: fs.readFileSync(rutas.certificado),
    clave: fs.readFileSync(rutas.clave),
  };
}

module.exports = { RUTAS, servidor };
