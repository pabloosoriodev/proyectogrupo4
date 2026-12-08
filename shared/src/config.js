// Único punto de lectura de configuración (ADR-0010). En local los valores vienen de `.env`;
// las variables del proceso tienen prioridad (comportamiento por defecto de dotenv, sin override).
require('dotenv').config({ quiet: true });

class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

function readRequired(name) {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    throw new ConfigError(`Falta la variable de entorno ${name}`);
  }
  return value.trim();
}

function readBoolean(name) {
  const value = readRequired(name).toLowerCase();
  if (value !== 'true' && value !== 'false') {
    throw new ConfigError(`La variable de entorno ${name} debe ser "true" o "false"`);
  }
  return value === 'true';
}

function readPositiveInteger(name) {
  const value = Number(readRequired(name));
  if (!Number.isInteger(value) || value <= 0) {
    throw new ConfigError(`La variable de entorno ${name} debe ser un entero positivo`);
  }
  return value;
}

// Una variable vacía cuenta como ausente (mismo criterio que readRequired).
function readOptional(name) {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    return null;
  }
  return value.trim();
}

function buildDbConfig(userVariable, passwordVariable) {
  return {
    host: readRequired('DB_HOST'),
    port: readPositiveInteger('DB_PORT'),
    database: readRequired('DB_NAME'),
    user: readRequired(userVariable),
    password: readRequired(passwordVariable),
    ssl: readBoolean('DB_SSL'),
    connectTimeoutMs: readPositiveInteger('DB_CONNECT_TIMEOUT_MS'),
  };
}

// Usuario de migraciones y dueño de la base (`db:migrate`, `db:check`; DEPLOY-01, decisión 2).
function getDbConfig() {
  return buildDbConfig('DB_USER', 'DB_PASSWORD');
}

// DEPLOY-01, caso A4: cada componente se conecta con su propio usuario en local.
function getApiDbConfig() {
  return buildDbConfig('DB_API_USER', 'DB_API_PASSWORD');
}

function getScraperDbConfig() {
  return buildDbConfig('DB_SCRAPER_USER', 'DB_SCRAPER_PASSWORD');
}

// Datos de conexión sin usuario ni contraseña: en AWS estos llegan del SecureString (decisión 4).
function getDbConnectionConfig() {
  return {
    host: readRequired('DB_HOST'),
    port: readPositiveInteger('DB_PORT'),
    database: readRequired('DB_NAME'),
    ssl: readBoolean('DB_SSL'),
    connectTimeoutMs: readPositiveInteger('DB_CONNECT_TIMEOUT_MS'),
  };
}

// Solo en AWS: nombre del SecureString con `{ "user", "password" }` de la función (decisión 4).
// Sin él (local) se usan las variables DB_API_* o DB_SCRAPER_* (caso B5).
function getDbCredentialsParameter() {
  return readOptional('DB_CREDENTIALS_PARAMETER');
}

function getCorsConfig() {
  return {
    allowedOrigin: readRequired('CORS_ALLOWED_ORIGIN'),
  };
}

function getApiConfig() {
  return {
    port: readPositiveInteger('API_PORT'),
  };
}

// HU-01: valores comunes al scraper en local y en AWS (decisión 10 del contrato).
function getScrapingConfig() {
  return {
    maxIntentos: readPositiveInteger('SCRAPING_MAX_INTENTOS'),
    timeoutMs: readPositiveInteger('SCRAPING_TIMEOUT_MS'),
    userAgent: readRequired('SCRAPING_USER_AGENT'),
  };
}

// HU-01: solo `npm run scrape:local` (archivo de comercios y DLQ en JSON Lines).
function getScrapingLocalConfig() {
  return {
    comerciosConfigPath: readRequired('COMERCIOS_CONFIG_PATH'),
    dlqLocalPath: readRequired('SCRAPING_DLQ_LOCAL_PATH'),
  };
}

// HU-01 en AWS: nombre del parámetro de Parameter Store (ADR-0010) y cola del pipeline.
function getOrquestadorAwsConfig() {
  return {
    comerciosParameterName: readRequired('COMERCIOS_PARAMETER_NAME'),
    queueUrl: readRequired('SCRAPING_QUEUE_URL'),
  };
}

// HU-01 en AWS: DLQ donde el scraper publica al agotar los intentos (decisión 15).
function getScraperAwsConfig() {
  return {
    dlqUrl: readRequired('SCRAPING_DLQ_URL'),
  };
}

module.exports = {
  ConfigError,
  getDbConfig,
  getApiDbConfig,
  getScraperDbConfig,
  getDbConnectionConfig,
  getDbCredentialsParameter,
  getCorsConfig,
  getApiConfig,
  getScrapingConfig,
  getScrapingLocalConfig,
  getOrquestadorAwsConfig,
  getScraperAwsConfig,
};
