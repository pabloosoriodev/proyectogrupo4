'use strict';

/**
 * Nombres y valores tomados textualmente de `contratos/CONTRATO-DEPLOY-01.md` (v5, Aprobado),
 * entrega 1: secciones A, B, C (con C5 y C6), E y F (F1 y F2). Las pruebas comparan contra estos valores; no
 * se ajustan al código.
 */

const path = require('path');
const { RAIZ_REPO } = require('../contrato');

// Archivos (interfaz observable 1, 2 y 5)
const ARCHIVOS = Object.freeze({
  plantilla: path.join(RAIZ_REPO, 'infra', 'template.yaml'),
  samconfig: path.join(RAIZ_REPO, 'infra', 'samconfig.toml'),
  nvmrc: path.join(RAIZ_REPO, '.nvmrc'),
  packageJson: path.join(RAIZ_REPO, 'package.json'),
  setupLocal: path.join(RAIZ_REPO, 'db', 'setup-local.sql'),
});

// A. Usuarios de base (nombres que no se negocian)
const USUARIO_DUENO = 'comparador_app';
const USUARIO_API = 'comparador_api';
const USUARIO_SCRAPER = 'comparador_scraper';
const CODIGO_SIN_PERMISO = '42501';

// A4 / decisión 3: variables locales por proceso
const VARIABLES_API = Object.freeze({ usuario: 'DB_API_USER', clave: 'DB_API_PASSWORD' });
const VARIABLES_SCRAPER = Object.freeze({
  usuario: 'DB_SCRAPER_USER',
  clave: 'DB_SCRAPER_PASSWORD',
});
const VARIABLES_MIGRACIONES = Object.freeze({ usuario: 'DB_USER', clave: 'DB_PASSWORD' });

// B. Secretos
const VARIABLES_CLAVE_PROHIBIDAS = Object.freeze([
  'DB_PASSWORD',
  'DB_API_PASSWORD',
  'DB_SCRAPER_PASSWORD',
]);
const PARAMETRO_PROHIBIDO = 'DbPassword';
const VARIABLE_CREDENCIALES = 'DB_CREDENTIALS_PARAMETER';
const SECRETO_API = '/comparador/prod/db/api';
const SECRETO_SCRAPER = '/comparador/prod/db/scraper';
const ACCION_LEER_PARAMETRO = 'ssm:GetParameter';
// v6, decisión 19: el orquestador lee también comercios, armado con !Sub y el parámetro Entorno.
const PARAMETRO_ENTORNO = 'Entorno';
const parametroComercios = (entorno) => `/comparador/${entorno}/comercios`;

// C. Límites (parámetros de la plantilla y sus valores por defecto)
const PARAMETROS_THROTTLING = Object.freeze({
  rate: Object.freeze({ nombre: 'ApiThrottlingRateLimit', defecto: 20 }),
  burst: Object.freeze({ nombre: 'ApiThrottlingBurstLimit', defecto: 40 }),
});
const PARAMETROS_CONCURRENCIA = Object.freeze({
  salud: Object.freeze({ nombre: 'HealthReservedConcurrency', defecto: 10 }),
  scraper: Object.freeze({ nombre: 'ScraperReservedConcurrency', defecto: 3 }),
  orquestador: Object.freeze({ nombre: 'OrquestadorReservedConcurrency', defecto: 1 }),
});

// E. samconfig.toml, entorno prod
const ENTORNO_SAMCONFIG = 'prod';
const VALORES_SAMCONFIG = Object.freeze({
  stack_name: 'comparador-prod',
  region: 'us-east-1',
  confirm_changeset: true,
  capabilities: 'CAPABILITY_IAM',
  resolve_s3: true,
});
// v4, decisión 16: valores exactos de parameter_overrides.
const OVERRIDES_V4 = Object.freeze({
  DbPort: '5432',
  DbName: 'comparador',
  DbSsl: 'true',
  DbConnectTimeoutMs: '3000',
  FunctionTimeoutSeconds: '10',
  FunctionMemorySize: '256',
  Entorno: 'prod',
  ScrapingTimeoutMs: '10000',
  ScraperFunctionTimeoutSeconds: '900',
  ScrapingQueueVisibilityTimeoutSeconds: '5400',
  OrquestadorFunctionTimeoutSeconds: '60',
});
// v4, decisión 17: fuera de parameter_overrides, con un comentario que explica por qué.
const FUERA_DE_OVERRIDES = Object.freeze(['DbHost', 'CorsAllowedOrigin', 'ScrapingUserAgent']);

// F. Node
const VERSION_NVMRC = '22.23.4';
const ENGINES = Object.freeze({ node: '22.x', npm: '10.x' });
// F3 (.npmrc con engine-strict) se quitó en la v5 (decisión 18): ningún caso lo prueba.

module.exports = {
  ARCHIVOS,
  USUARIO_DUENO,
  USUARIO_API,
  USUARIO_SCRAPER,
  CODIGO_SIN_PERMISO,
  VARIABLES_API,
  VARIABLES_SCRAPER,
  VARIABLES_MIGRACIONES,
  VARIABLES_CLAVE_PROHIBIDAS,
  PARAMETRO_PROHIBIDO,
  VARIABLE_CREDENCIALES,
  SECRETO_API,
  SECRETO_SCRAPER,
  ACCION_LEER_PARAMETRO,
  PARAMETRO_ENTORNO,
  parametroComercios,
  PARAMETROS_THROTTLING,
  PARAMETROS_CONCURRENCIA,
  ENTORNO_SAMCONFIG,
  VALORES_SAMCONFIG,
  OVERRIDES_V4,
  FUERA_DE_OVERRIDES,
  VERSION_NVMRC,
  ENGINES,
};
