'use strict';

/**
 * Nombres y valores tomados textualmente de `contratos/CONTRATO-DEPLOY-01.md` (v3, Aprobado),
 * entrega 1: secciones A, B, C, E y F.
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

module.exports = {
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
