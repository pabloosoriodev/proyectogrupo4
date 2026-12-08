// Lambda de GET /v1/health (contrato en openapi.yaml): ejecuta SELECT 1 contra PostgreSQL.
const { randomUUID } = require('node:crypto');
const shared = require('@proyectogrupo4/shared');

const HEALTH_QUERY = 'SELECT 1';

function createHealthHandler({ getPool, getCorsConfig, logger }) {
  function buildHeaders(requestId) {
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

  return async function handler(event, context) {
    const requestId = context?.awsRequestId ?? event?.requestContext?.requestId ?? randomUUID();
    const headers = buildHeaders(requestId);

    try {
      const pool = await getPool();
      await pool.query(HEALTH_QUERY);
      logger.info('Health check: base de datos disponible', { requestId, db: 'ok' });
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ status: 'ok', db: 'ok' }),
      };
    } catch (error) {
      logger.error('Health check: base de datos no disponible', {
        requestId,
        db: 'error',
        error: logger.serializeError(error),
      });
      return {
        statusCode: 503,
        headers,
        body: JSON.stringify({ status: 'degraded', db: 'error' }),
      };
    }
  };
}

// El pool se crea fuera del handler para reutilizar la conexión entre invocaciones (ADR-0002).
// Usa el usuario de la API, que solo lee (DEPLOY-01, SEC-01); en AWS sus credenciales salen de
// Parameter Store al arrancar. Una lectura fallida no se guarda: la siguiente petición reintenta.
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

module.exports = {
  createHealthHandler,
  handler: createHealthHandler({
    getPool,
    getCorsConfig: shared.getCorsConfig,
    logger: shared.logger,
  }),
};
