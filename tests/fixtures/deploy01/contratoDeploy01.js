'use strict';

/**
 * Nombres y valores tomados textualmente de `contratos/CONTRATO-DEPLOY-01.md` (v3, Aprobado),
 * entrega 1: secciones A, B, C, E y F; entrega 3 (v3.3): sección I.
 */

// A. Usuarios de base (variables locales)
const VARIABLES_USUARIOS = Object.freeze({
  apiUser: 'DB_API_USER',
  apiPassword: 'DB_API_PASSWORD',
  scraperUser: 'DB_SCRAPER_USER',
  scraperPassword: 'DB_SCRAPER_PASSWORD',
});
const CODIGO_SIN_PERMISO = '42501';

// B. Secretos
const VARIABLE_CREDENCIALES_AWS = 'DB_CREDENTIALS_PARAMETER';
const VARIABLES_CON_CONTRASENA = Object.freeze([
  'DB_PASSWORD',
  'DB_API_PASSWORD',
  'DB_SCRAPER_PASSWORD',
]);
const PARAMETRO_PROHIBIDO = 'DbPassword';
const PARAMETRO_CREDENCIALES_API = '/comparador/${Entorno}/db/api';
const PARAMETRO_CREDENCIALES_SCRAPER = '/comparador/${Entorno}/db/scraper';

// C. Límites y concurrencia
const THROTTLING = Object.freeze({
  rate: { parametro: 'ApiThrottlingRateLimit', porDefecto: 20, propiedad: 'ThrottlingRateLimit' },
  burst: {
    parametro: 'ApiThrottlingBurstLimit',
    porDefecto: 40,
    propiedad: 'ThrottlingBurstLimit',
  },
});
const CONCURRENCIA = Object.freeze({
  salud: { parametro: 'HealthReservedConcurrency', porDefecto: 10 },
  scraper: { parametro: 'ScraperReservedConcurrency', porDefecto: 3 },
  orquestador: { parametro: 'OrquestadorReservedConcurrency', porDefecto: 1 },
});

// E. samconfig.toml
const ENTORNOS = Object.freeze({
  dev: Object.freeze({ stack: 'comparador-dev', region: 'us-east-2' }),
  prod: Object.freeze({ stack: 'comparador-prod', region: 'us-east-1' }),
});
const CAPACIDADES = 'CAPABILITY_IAM';

// F. Node obligatorio
const VERSION_NVMRC = '22.23.4';
const ENGINES = Object.freeze({ node: '22.x', npm: '10.x' });

// I. Conexión TLS a RDS (v3.2–v3.3, decisiones 20 y 21)
const RUTA_BUNDLE_RDS = 'infra/certs/rds-global-bundle.pem';
const VARIABLE_SSL = 'DB_SSL';
const VARIABLE_CA_SSL = 'DB_SSL_CA_PATH';
const ARCHIVO_ENV_EJEMPLO = '.env.example';
// I7: clientes con su comando público y la pareja de variables de usuario que usa (A4).
const CLIENTES_TLS = Object.freeze({
  api: Object.freeze({ comando: 'dev:api', variableUsuario: 'DB_API_USER' }),
  scraper: Object.freeze({ comando: 'scrape:local', variableUsuario: 'DB_SCRAPER_USER' }),
  migraciones: Object.freeze({ comando: 'db:migrate', variableUsuario: 'DB_USER' }),
  chequeo: Object.freeze({ comando: 'db:check', variableUsuario: 'DB_USER' }),
});
// I8
const COMANDOS_BUILD_TLS = Object.freeze(['build:api', 'build:scraper']);

module.exports = {
  RUTA_BUNDLE_RDS,
  VARIABLE_SSL,
  VARIABLE_CA_SSL,
  ARCHIVO_ENV_EJEMPLO,
  CLIENTES_TLS,
  COMANDOS_BUILD_TLS,
  VARIABLES_USUARIOS,
  CODIGO_SIN_PERMISO,
  VARIABLE_CREDENCIALES_AWS,
  VARIABLES_CON_CONTRASENA,
  PARAMETRO_PROHIBIDO,
  PARAMETRO_CREDENCIALES_API,
  PARAMETRO_CREDENCIALES_SCRAPER,
  THROTTLING,
  CONCURRENCIA,
  ENTORNOS,
  CAPACIDADES,
  VERSION_NVMRC,
  ENGINES,
};
