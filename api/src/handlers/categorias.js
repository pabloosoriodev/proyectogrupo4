// Lambda de GET /v1/categorias (contrato HU-03, sección F; openapi.yaml): categorías para el filtro
// de la búsqueda. Solo las que tienen al menos un producto con publicaciones de comercios activos.
const shared = require('@proyectogrupo4/shared');
const { MENSAJE_SERVICIO_NO_DISPONIBLE, crearRespondedor, getPool } = require('../respuestas');

const LISTAR = `
  SELECT c.id::text AS id, c.nombre
  FROM categoria c
  WHERE EXISTS (
    SELECT 1
    FROM producto_grupo g
    JOIN publicacion p ON p.grupo_id = g.id
    JOIN comercio co ON co.id = p.comercio_id AND co.activo
    WHERE g.categoria_id = c.id
  )
  ORDER BY c.nombre_normalizado ASC, c.id ASC
`;

function createCategoriasHandler({ getPool: obtenerPool, getCorsConfig, logger }) {
  const respuestas = crearRespondedor({ getCorsConfig, logger });

  return async function handler(event, context) {
    const requestId = respuestas.idDePeticion(event, context);
    try {
      const pool = await obtenerPool();
      const { rows } = await pool.query(LISTAR);
      logger.info('Lista de categorías', { requestId, categorias: rows.length });
      return respuestas.json(
        200,
        rows.map((fila) => ({ id: fila.id, nombre: fila.nombre })),
        requestId,
      );
    } catch (error) {
      logger.error('Lista de categorías: base de datos no disponible', {
        requestId,
        error: logger.serializeError(error),
      });
      return respuestas.mensaje(503, MENSAJE_SERVICIO_NO_DISPONIBLE, requestId);
    }
  };
}

module.exports = {
  createCategoriasHandler,
  handler: createCategoriasHandler({
    getPool,
    getCorsConfig: shared.getCorsConfig,
    logger: shared.logger,
  }),
};
