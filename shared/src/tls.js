// TLS hacia PostgreSQL (ADR-0003; DEPLOY-01, sección I, decisiones 20 y 21).
// Con DB_SSL=true la conexión siempre verifica el certificado del servidor (rejectUnauthorized:
// true, nunca false) con la CA de Amazon RDS, que Node no trae, o con la de DB_SSL_CA_PATH.
const fs = require('node:fs');
const path = require('node:path');
const { ConfigError } = require('./config');

const RDS_CA_BUNDLE_FILE = 'rds-global-bundle.pem';

// Dónde está el bundle de RDS (caso I1/I8): junto al código empaquetado por build:api y
// build:scraper (infra/dist/...) o, al ejecutar desde el repositorio, en infra/certs/.
const RDS_CA_BUNDLE_PATHS = [
  path.join(__dirname, RDS_CA_BUNDLE_FILE),
  path.join(__dirname, '..', '..', 'infra', 'certs', RDS_CA_BUNDLE_FILE),
];

// Una lectura por archivo y proceso (contenedor de Lambda).
const cache = new Map();

function readCa(filePath, origin) {
  if (!cache.has(filePath)) {
    let ca;
    try {
      ca = fs.readFileSync(filePath, 'utf8');
    } catch (error) {
      throw new ConfigError(`No se pudo leer la CA de PostgreSQL (${origin}): ${error.message}`);
    }
    if (!ca.includes('-----BEGIN CERTIFICATE-----')) {
      throw new ConfigError(`La CA de PostgreSQL (${origin}) no contiene certificados PEM`);
    }
    cache.set(filePath, ca);
  }
  return cache.get(filePath);
}

function findRdsCaBundle() {
  const found = RDS_CA_BUNDLE_PATHS.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new ConfigError(`No se encontró el bundle de CA de RDS (${RDS_CA_BUNDLE_FILE})`);
  }
  return found;
}

/**
 * Opción `ssl` de pg: `false` sin SSL (caso I6); con SSL, la CA configurada y verificación
 * obligatoria (casos I2 e I3). Si la CA no se puede leer, falla antes de conectar.
 */
function buildSslOptions({ ssl, sslCaPath = null }) {
  if (!ssl) {
    return false;
  }
  const ca = sslCaPath
    ? readCa(path.resolve(sslCaPath), 'DB_SSL_CA_PATH')
    : readCa(findRdsCaBundle(), RDS_CA_BUNDLE_FILE);
  return { ca, rejectUnauthorized: true };
}

module.exports = { buildSslOptions, RDS_CA_BUNDLE_FILE };
