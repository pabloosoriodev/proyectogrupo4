// Configuración de la búsqueda (HU-03, ADR-0010). En AWS la función recibe los nombres de sus
// parámetros de Parameter Store y los lee al arrancar (una vez por contenedor); en local, las
// variables UMBRAL_BUSQUEDA y RESULTADOS_POR_PAGINA. En local nunca se llama a AWS.
const {
  getBusquedaAwsConfig,
  getBusquedaLocalConfig,
  parseResultadosPorPagina,
  parseUmbralBusqueda,
} = require('./config');
const { leerParametro } = require('./credenciales');

let cache;

async function leerDeAws(nombres, leer) {
  const [umbral, porPagina] = await Promise.all([
    leer(nombres.umbralParameterName),
    leer(nombres.resultadosPorPaginaParameterName),
  ]);
  return {
    umbralBusqueda: parseUmbralBusqueda(umbral, nombres.umbralParameterName),
    resultadosPorPagina: parseResultadosPorPagina(
      porPagina,
      nombres.resultadosPorPaginaParameterName,
    ),
  };
}

/** { umbralBusqueda, resultadosPorPagina }; un fallo no se guarda, la siguiente petición reintenta. */
async function resolveBusquedaConfig({ leer = leerParametro } = {}) {
  const nombres = getBusquedaAwsConfig();
  if (nombres === null) {
    return getBusquedaLocalConfig();
  }
  if (!cache) {
    cache = leerDeAws(nombres, leer).catch((error) => {
      cache = undefined;
      throw error;
    });
  }
  return cache;
}

function clearBusquedaCache() {
  cache = undefined;
}

module.exports = { resolveBusquedaConfig, clearBusquedaCache };
