// Configuración de la comparación de precios (HU-04, ADR-0010): HORAS_PRECIO_VIGENTE, el entero
// mayor que 0 de horas que un precio se considera actualizado. En AWS la función recibe el nombre de
// su parámetro de Parameter Store y lo lee al arrancar (una vez por contenedor); en local, la
// variable. En local nunca se llama a AWS. Vacío o ausente cuenta como falta.
const { ConfigError } = require('./config');
const { leerParametro } = require('./credenciales');

function parseHorasPrecioVigente(texto, origen = 'la variable de entorno HORAS_PRECIO_VIGENTE') {
  const valor = typeof texto === 'string' ? texto.trim() : '';
  const numero = /^\d+$/.test(valor) ? Number(valor) : Number.NaN;
  if (!Number.isSafeInteger(numero) || numero < 1) {
    throw new ConfigError(`HORAS_PRECIO_VIGENTE debe ser un entero mayor que 0 (${origen})`);
  }
  return numero;
}

function getPreciosLocalConfig() {
  const valor = process.env.HORAS_PRECIO_VIGENTE;
  if (valor === undefined || valor.trim() === '') {
    throw new ConfigError('Falta la variable de entorno HORAS_PRECIO_VIGENTE');
  }
  return { horasPrecioVigente: parseHorasPrecioVigente(valor) };
}

let cache;

/** { horasPrecioVigente }; un fallo no se guarda, la siguiente petición reintenta. */
async function resolvePreciosConfig({ leer = leerParametro } = {}) {
  const nombre = process.env.HORAS_PRECIO_VIGENTE_PARAMETER_NAME?.trim() ?? '';
  if (nombre === '') {
    return getPreciosLocalConfig();
  }
  if (!cache) {
    cache = leer(nombre)
      .then((texto) => ({ horasPrecioVigente: parseHorasPrecioVigente(texto, nombre) }))
      .catch((error) => {
        cache = undefined;
        throw error;
      });
  }
  return cache;
}

function clearPreciosCache() {
  cache = undefined;
}

module.exports = {
  parseHorasPrecioVigente,
  getPreciosLocalConfig,
  resolvePreciosConfig,
  clearPreciosCache,
};
