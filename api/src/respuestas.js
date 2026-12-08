// Piezas comunes de los handlers de lectura de HU-03 (productos y categorías): cabeceras con CORS,
// respuestas JSON, mensajes de error del contrato y el pool de solo lectura.
const { randomUUID } = require('node:crypto');
const shared = require('@proyectogrupo4/shared');

const MENSAJE_SERVICIO_NO_DISPONIBLE = 'Servicio no disponible.';

function crearRespondedor({ getCorsConfig, logger }) {
  function cabeceras(requestId) {
    const headers = { 'Content-Type': 'application/json' };
    try {
      headers['Access-Control-Allow-Origin'] = getCorsConfig().allowedOrigin;
    } catch (error) {
      logger.error('No se pudo leer la configuración de CORS', {
        requestId,
        error: logger.serializeError(error),
      });
    }
    return headers;
  }

  return {
    idDePeticion: (event, context) =>
      context?.awsRequestId ?? event?.requestContext?.requestId ?? randomUUID(),
    json: (statusCode, cuerpo, requestId) => ({
      statusCode,
      headers: cabeceras(requestId),
      body: JSON.stringify(cuerpo),
    }),
    mensaje: (statusCode, message, requestId) => ({
      statusCode,
      headers: cabeceras(requestId),
      body: JSON.stringify({ message }),
    }),
  };
}

// Usuario de la API, que solo lee (DEPLOY-01, SEC-01); en AWS sus credenciales salen de Parameter
// Store al arrancar. Una lectura fallida no se guarda: la siguiente petición reintenta.
let poolPromise;
function getPool() {
  if (!poolPromise) {
    poolPromise = shared
      .resolveDbConfig('api')
      .then((dbConfig) => shared.createPool(dbConfig))
      .catch((error) => {
        poolPromise = undefined;
        throw error;
      });
  }
  return poolPromise;
}

module.exports = { MENSAJE_SERVICIO_NO_DISPONIBLE, crearRespondedor, getPool };
