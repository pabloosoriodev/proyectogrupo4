// Credenciales de base de datos por componente (DEPLOY-01, SEC-01; ADR-0010).
// En AWS la función recibe el nombre de su SecureString en DB_CREDENTIALS_PARAMETER, con el JSON
// { "user": "...", "password": "..." }, y lo lee al arrancar (una vez por contenedor). En local no
// se llama a AWS nunca: se usan las variables DB_*_USER/PASSWORD del componente.
const {
  ConfigError,
  getDbConfig,
  getDbConnectionConfig,
  getDbCredentialsParameterName,
} = require('./config');

// El SDK se carga al usarse, para que el uso local no dependa de él.
let cliente;

async function leerParametro(nombre) {
  const { SSMClient, GetParameterCommand } = require('@aws-sdk/client-ssm');
  if (!cliente) {
    cliente = new SSMClient({});
  }
  const { Parameter } = await cliente.send(
    new GetParameterCommand({ Name: nombre, WithDecryption: true }),
  );
  return Parameter.Value;
}

function parsearCredenciales(texto, nombre) {
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    // Nunca se incluye el contenido: es un secreto.
    throw new ConfigError(`El parámetro ${nombre} no es un JSON válido`);
  }
  const valido = (valor) => typeof valor === 'string' && valor !== '';
  if (
    datos === null ||
    typeof datos !== 'object' ||
    !valido(datos.user) ||
    !valido(datos.password)
  ) {
    throw new ConfigError(
      `El parámetro ${nombre} debe ser un JSON { "user": "...", "password": "..." }`,
    );
  }
  return { user: datos.user, password: datos.password };
}

// Una lectura por contenedor y parámetro; un fallo no se guarda, para reintentar en la siguiente.
const cache = new Map();

function leerCredenciales(nombre, leer) {
  if (!cache.has(nombre)) {
    const lectura = leer(nombre).then((texto) => parsearCredenciales(texto, nombre));
    lectura.catch(() => cache.delete(nombre));
    cache.set(nombre, lectura);
  }
  return cache.get(nombre);
}

/**
 * Configuración de base de datos del componente ('api' o 'scraper'). Con
 * DB_CREDENTIALS_PARAMETER lee usuario y contraseña de Parameter Store; sin ella, de las variables
 * locales.
 */
async function resolveDbConfig(component, { leer = leerParametro } = {}) {
  const nombre = getDbCredentialsParameterName();
  if (nombre === null) {
    return getDbConfig(component);
  }
  return { ...getDbConnectionConfig(), ...(await leerCredenciales(nombre, leer)) };
}

function clearCredentialsCache() {
  cache.clear();
}

module.exports = { leerParametro, resolveDbConfig, clearCredentialsCache };
