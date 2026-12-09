// Lambda de GET /v1/productos/{id}/precios (contrato HU-04; openapi.yaml): el precio de un producto
// en cada comercio activo, del más barato al más caro. Solo ejecuta SELECT.
const shared = require('@proyectogrupo4/shared');
const { MENSAJE_SERVICIO_NO_DISPONIBLE, crearRespondedor, getPool } = require('../respuestas');
const { formatearTamano } = require('../tamano');

const MENSAJE_NO_ENCONTRADO = 'Producto no encontrado.';
const MS_POR_HORA = 3_600_000;
// Un bigint de PostgreSQL tiene como máximo 19 dígitos; con más no puede existir ese producto.
const MAXIMO_DIGITOS_ID = 18;

// Un precio por comercio (HU-02, criterio 6): el menor para comparar (oferta si existe; si no, el
// regular), y con empate la captura más reciente y luego el menor id. Solo comercios activos.
// $1 = id del producto. Sin filas: no existe o no tiene precios activos (404).
const PRECIOS = `
  WITH mejores AS (
    SELECT DISTINCT ON (p.comercio_id)
      co.nombre AS comercio, p.precio_regular, p.precio_oferta,
      COALESCE(p.precio_oferta, p.precio_regular) AS precio_comparacion,
      p.url, p.fecha_captura, p.comercio_id
    FROM publicacion p
    JOIN comercio co ON co.id = p.comercio_id AND co.activo
    WHERE p.grupo_id = $1::bigint
    ORDER BY p.comercio_id, COALESCE(p.precio_oferta, p.precio_regular) ASC,
             p.fecha_captura DESC, p.id ASC
  )
  SELECT
    g.id::text AS id, g.nombre_display, g.marca_display,
    g.tamano_valor, g.tamano_unidad, g.multiplo,
    m.comercio, m.precio_regular, m.precio_oferta, m.precio_comparacion, m.url, m.fecha_captura
  FROM producto_grupo g
  JOIN mejores m ON true
  WHERE g.id = $1::bigint
  ORDER BY m.precio_comparacion ASC, normalizar_texto(m.comercio) ASC, m.comercio_id ASC
`;

const aNumero = (valor) => (valor === null ? null : Number(valor));

function createPreciosHandler({ getPool: obtenerPool, getPreciosConfig, getCorsConfig, logger }) {
  const respuestas = crearRespondedor({ getCorsConfig, logger });

  return async function handler(event, context) {
    const requestId = respuestas.idDePeticion(event, context);
    // Una configuración inválida no es un fallo de la base: la función falla (caso E2).
    const { horasPrecioVigente } = await getPreciosConfig();

    // A2: un id que no es un número entero positivo no puede existir.
    const id = event?.pathParameters?.id;
    if (typeof id !== 'string' || !/^\d+$/.test(id) || id.length > MAXIMO_DIGITOS_ID) {
      return respuestas.mensaje(404, MENSAJE_NO_ENCONTRADO, requestId);
    }

    try {
      const pool = await obtenerPool();
      const { rows } = await pool.query(PRECIOS, [id]);
      if (rows.length === 0) {
        return respuestas.mensaje(404, MENSAJE_NO_ENCONTRADO, requestId);
      }
      const ahora = Date.now();
      const [primera] = rows;
      logger.info('Precios de un producto', { requestId, productoId: id, comercios: rows.length });
      return respuestas.json(
        200,
        {
          producto: {
            id: primera.id,
            nombre: primera.nombre_display,
            marca: primera.marca_display ?? null,
            tamano: formatearTamano(primera),
          },
          precios: rows.map((fila) => ({
            comercio: fila.comercio,
            precioRegular: aNumero(fila.precio_regular),
            precioOferta: aNumero(fila.precio_oferta),
            precioComparacion: aNumero(fila.precio_comparacion),
            url: fila.url,
            fechaCaptura: fila.fecha_captura.toISOString(),
            // B7: con más de HORAS_PRECIO_VIGENTE de antigüedad no está actualizado.
            actualizadoHoy:
              ahora - fila.fecha_captura.getTime() <= horasPrecioVigente * MS_POR_HORA,
          })),
        },
        requestId,
      );
    } catch (error) {
      logger.error('Precios de un producto: base de datos no disponible', {
        requestId,
        error: logger.serializeError(error),
      });
      return respuestas.mensaje(503, MENSAJE_SERVICIO_NO_DISPONIBLE, requestId);
    }
  };
}

module.exports = {
  createPreciosHandler,
  handler: createPreciosHandler({
    getPool,
    getPreciosConfig: shared.resolvePreciosConfig,
    getCorsConfig: shared.getCorsConfig,
    logger: shared.logger,
  }),
};
