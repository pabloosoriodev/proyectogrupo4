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

// Conexión sin credenciales: la misma para todos los componentes (DEPLOY-01, SEC-01).
// `sslCaPath` (DB_SSL_CA_PATH, opcional; vacía = ausente): CA con la que se verifica el certificado
// del servidor en lugar del bundle de RDS del repositorio (DEPLOY-01, casos I2 e I3).
function getDbConnectionConfig() {
  const sslCaPath = process.env.DB_SSL_CA_PATH;
  return {
    host: readRequired('DB_HOST'),
    port: readPositiveInteger('DB_PORT'),
    database: readRequired('DB_NAME'),
    ssl: readBoolean('DB_SSL'),
    sslCaPath: sslCaPath === undefined || sslCaPath.trim() === '' ? null : sslCaPath.trim(),
    connectTimeoutMs: readPositiveInteger('DB_CONNECT_TIMEOUT_MS'),
  };
}

// Variables de entorno con el usuario de cada componente (DEPLOY-01, decisión 3): 'app' es el
// dueño de la base y de las migraciones (db:migrate, db:check); 'api' solo lee; 'scraper' escribe
// precios.
const DB_CREDENTIAL_VARIABLES = {
  app: ['DB_USER', 'DB_PASSWORD'],
  api: ['DB_API_USER', 'DB_API_PASSWORD'],
  scraper: ['DB_SCRAPER_USER', 'DB_SCRAPER_PASSWORD'],
};

function getDbConfig(component = 'app') {
  const variables = DB_CREDENTIAL_VARIABLES[component];
  if (!variables) {
    throw new ConfigError(`Componente de base de datos desconocido: ${component}`);
  }
  return {
    ...getDbConnectionConfig(),
    user: readRequired(variables[0]),
    password: readRequired(variables[1]),
  };
}

// En AWS la función recibe solo el nombre de su SecureString (ADR-0010; DEPLOY-01, decisión 4).
// Vacío o ausente cuenta como que no está: en local se usan las variables DB_*_USER/PASSWORD.
function getDbCredentialsParameterName() {
  const value = process.env.DB_CREDENTIALS_PARAMETER;
  return value === undefined || value.trim() === '' ? null : value.trim();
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

// HU-02 v5: npm run db:reagrupar solo necesita el JSON de comercios (diccionarios), no la DLQ.
function getComerciosConfigPath() {
  return readRequired('COMERCIOS_CONFIG_PATH');
}

// HU-02: umbral de similitud (ADR-0010). Un número entre 0 y 1; vacío o ausente cuenta como falta.
function parseUmbralSimilitud(texto, origen = 'la variable de entorno UMBRAL_SIMILITUD') {
  const valor = typeof texto === 'string' ? texto.trim() : '';
  const numero = /^(\d+\.?\d*|\.\d+)$/.test(valor) ? Number(valor) : Number.NaN;
  if (!(numero >= 0 && numero <= 1)) {
    throw new ConfigError(`UMBRAL_SIMILITUD debe ser un número entre 0 y 1 (${origen})`);
  }
  return numero;
}

// HU-02 en local: UMBRAL_SIMILITUD viene del entorno.
function getAgrupacionLocalConfig() {
  return { umbralSimilitud: parseUmbralSimilitud(readRequired('UMBRAL_SIMILITUD')) };
}

// HU-02 en AWS: nombre del parámetro de Parameter Store con el umbral (ADR-0010).
function getAgrupacionAwsConfig() {
  return { umbralParameterName: readRequired('UMBRAL_SIMILITUD_PARAMETER_NAME') };
}

// HU-03: umbral de búsqueda (número entre 0 y 1) y resultados por página (entero mayor que 0).
// Vacío o ausente cuenta como falta; el mensaje nombra la variable (caso H3).
function parseUmbralBusqueda(texto, origen = 'la variable de entorno UMBRAL_BUSQUEDA') {
  const valor = typeof texto === 'string' ? texto.trim() : '';
  const numero = /^(\d+\.?\d*|\.\d+)$/.test(valor) ? Number(valor) : Number.NaN;
  if (!(numero >= 0 && numero <= 1)) {
    throw new ConfigError(`UMBRAL_BUSQUEDA debe ser un número entre 0 y 1 (${origen})`);
  }
  return numero;
}

function parseResultadosPorPagina(texto, origen = 'la variable de entorno RESULTADOS_POR_PAGINA') {
  const valor = typeof texto === 'string' ? texto.trim() : '';
  const numero = /^\d+$/.test(valor) ? Number(valor) : Number.NaN;
  if (!Number.isSafeInteger(numero) || numero <= 0) {
    throw new ConfigError(`RESULTADOS_POR_PAGINA debe ser un entero mayor que 0 (${origen})`);
  }
  return numero;
}

// HU-03 en local: las dos variables vienen del entorno.
function getBusquedaLocalConfig() {
  return {
    umbralBusqueda: parseUmbralBusqueda(readRequired('UMBRAL_BUSQUEDA')),
    resultadosPorPagina: parseResultadosPorPagina(readRequired('RESULTADOS_POR_PAGINA')),
  };
}

// HU-03 en AWS: nombres de los parámetros de Parameter Store (ADR-0010). Si no están definidos
// los dos, la API usa las variables locales.
function getBusquedaAwsConfig() {
  const umbral = process.env.UMBRAL_BUSQUEDA_PARAMETER_NAME?.trim() ?? '';
  const porPagina = process.env.RESULTADOS_POR_PAGINA_PARAMETER_NAME?.trim() ?? '';
  if (umbral === '' && porPagina === '') {
    return null;
  }
  return {
    umbralParameterName: readRequired('UMBRAL_BUSQUEDA_PARAMETER_NAME'),
    resultadosPorPaginaParameterName: readRequired('RESULTADOS_POR_PAGINA_PARAMETER_NAME'),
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
  getDbConnectionConfig,
  getDbCredentialsParameterName,
  getCorsConfig,
  getApiConfig,
  getScrapingConfig,
  getScrapingLocalConfig,
  getComerciosConfigPath,
  getOrquestadorAwsConfig,
  getScraperAwsConfig,
  parseUmbralSimilitud,
  getAgrupacionLocalConfig,
  getAgrupacionAwsConfig,
  parseUmbralBusqueda,
  parseResultadosPorPagina,
  getBusquedaLocalConfig,
  getBusquedaAwsConfig,
};
