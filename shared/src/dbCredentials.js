// Credenciales de base por componente (DEPLOY-01, SEC-01; ADR-0003 y ADR-0010).
// - En AWS: DB_CREDENTIALS_PARAMETER nombra un SecureString `{ "user": "...", "password": "..." }`
//   que la función lee al arrancar (decisión 4). Sin contraseñas en `Environment` (caso B1).
// - En local: variables DB_API_* o DB_SCRAPER_*; nunca se llama a AWS (caso B5).
const {
  ConfigError,
  getApiDbConfig,
  getDbConnectionConfig,
  getDbCredentialsParameter,
  getScraperDbConfig,
} = require('./config');
const { createPool } = require('./db');
const parameterStore = require('./parameterStore');

function parseCredentials(text, parameterName) {
  let credentials;
  try {
    credentials = JSON.parse(text);
  } catch {
    throw new ConfigError(`El parámetro ${parameterName} no es un JSON válido`);
  }
  const valid = (value) => typeof value === 'string' && value.trim() !== '';
  if (!credentials || !valid(credentials.user) || !valid(credentials.password)) {
    throw new ConfigError(`El parámetro ${parameterName} debe tener "user" y "password"`);
  }
  return { user: credentials.user, password: credentials.password };
}

async function loadDbConfig(getLocalConfig, { readParameter = parameterStore.readParameter } = {}) {
  const parameterName = getDbCredentialsParameter();
  if (!parameterName) {
    return getLocalConfig();
  }
  const connection = getDbConnectionConfig();
  const credentials = parseCredentials(await readParameter(parameterName), parameterName);
  return { ...connection, ...credentials };
}

function loadApiDbConfig(options) {
  return loadDbConfig(getApiDbConfig, options);
}

function loadScraperDbConfig(options) {
  return loadDbConfig(getScraperDbConfig, options);
}

// Pool creado en la primera invocación y reutilizado por el contenedor (ADR-0002): el secreto se
// lee una sola vez. Si la carga falla, la siguiente invocación lo vuelve a intentar.
function createPoolOnDemand(loadConfig, poolOptions) {
  let poolPromise;
  return function getPool() {
    if (!poolPromise) {
      poolPromise = Promise.resolve()
        .then(loadConfig)
        .then((dbConfig) => createPool(dbConfig, poolOptions));
      poolPromise.catch(() => {
        poolPromise = undefined;
      });
    }
    return poolPromise;
  };
}

module.exports = {
  parseCredentials,
  loadApiDbConfig,
  loadScraperDbConfig,
  createPoolOnDemand,
};
