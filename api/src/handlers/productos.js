// Lambda de GET /v1/productos (contrato HU-03, secciones A a E y G; openapi.yaml): búsqueda de
// productos agrupados por nombre, marca o categoría. Solo ejecuta SELECT.
const shared = require('@proyectogrupo4/shared');
const { MENSAJE_SERVICIO_NO_DISPONIBLE, crearRespondedor, getPool } = require('../respuestas');

const MENSAJE_TERMINO = 'El término de búsqueda debe tener entre 2 y 100 caracteres.';
const MENSAJE_PAGINA = 'El parámetro page debe ser un entero mayor o igual que 1.';
const TERMINO_MINIMO = 2;
const TERMINO_MAXIMO = 100;

// Un precio por comercio (el menor, con la oferta si existe; RN-7) y solo comercios activos
// (decisión 6). Los grupos sin ninguna publicación activa no aparecen (D9).
// $1 término normalizado (solo [a-z0-9 ], sin comodines de LIKE), $2 marca normalizada o null,
// $3 categoría normalizada o null, $4 umbral de búsqueda, $5 resultados por página, $6 desplazamiento.
// Orden (E1): los que contienen el término, mayor similitud, menor precio, menor id.
const BUSCAR = `
  WITH candidatos AS (
    SELECT
      g.id, g.nombre_display, g.marca_display, g.marca_normalizada,
      g.tamano_valor, g.tamano_unidad, g.multiplo,
      r.precio_min, r.cantidad_comercios,
      (
        normalizar_texto(g.nombre_display) LIKE '%' || $1::text || '%'
        OR COALESCE(g.marca_normalizada, '') LIKE '%' || $1::text || '%'
        OR COALESCE(c.nombre_normalizado, '') LIKE '%' || $1::text || '%'
      ) AS contiene,
      similarity(normalizar_texto(g.nombre_display), $1::text) AS similitud
    FROM producto_grupo g
    LEFT JOIN categoria c ON c.id = g.categoria_id
    CROSS JOIN LATERAL (
      SELECT MIN(por_comercio.precio) AS precio_min, COUNT(*) AS cantidad_comercios
      FROM (
        SELECT MIN(COALESCE(p.precio_oferta, p.precio_regular)) AS precio
        FROM publicacion p
        JOIN comercio co ON co.id = p.comercio_id AND co.activo
        WHERE p.grupo_id = g.id
        GROUP BY p.comercio_id
      ) por_comercio
    ) r
    WHERE r.cantidad_comercios > 0
      AND ($3::text IS NULL OR c.nombre_normalizado = $3::text)
      AND (
        normalizar_texto(g.nombre_display) LIKE '%' || $1::text || '%'
        OR COALESCE(g.marca_normalizada, '') LIKE '%' || $1::text || '%'
        OR COALESCE(c.nombre_normalizado, '') LIKE '%' || $1::text || '%'
        OR similarity(normalizar_texto(g.nombre_display), $1::text) >= $4::real
      )
  ),
  filtrados AS (
    SELECT * FROM candidatos WHERE $2::text IS NULL OR marca_normalizada = $2::text
  )
  SELECT
    (SELECT COUNT(*) FROM filtrados)::int AS total,
    (
      SELECT COALESCE(json_agg(m.marca ORDER BY m.clave), '[]'::json)
      FROM (
        SELECT normalizar_texto(marca_display) AS clave, MIN(marca_display) AS marca
        FROM candidatos
        WHERE marca_display IS NOT NULL AND normalizar_texto(marca_display) <> ''
        GROUP BY 1
      ) m
    ) AS marcas,
    (
      SELECT COALESCE(json_agg(row_to_json(t) ORDER BY t.orden), '[]'::json)
      FROM (
        SELECT
          id::text AS id, nombre_display AS nombre, marca_display AS marca,
          tamano_valor, tamano_unidad, multiplo, precio_min,
          cantidad_comercios AS "cantidadComercios",
          row_number() OVER (ORDER BY contiene DESC, similitud DESC, precio_min ASC, id ASC) AS orden
        FROM filtrados
        ORDER BY orden
        LIMIT $5::int OFFSET $6::bigint
      ) t
    ) AS productos
`;

const redondear = (numero) => Math.round(numero * 1000) / 1000;

// D7: 1500 ml -> "1.5 L", 1000 g -> "1 kg", 6 u -> "6 u", multipaquete -> "6 x 330 ml".
function formatearTamano({ tamano_valor: valor, tamano_unidad: unidad, multiplo }) {
  if (valor === null || unidad === null) {
    return null;
  }
  const cantidad = Number(valor);
  let texto;
  if (unidad === 'ml' && cantidad >= 1000) {
    texto = `${redondear(cantidad / 1000)} L`;
  } else if (unidad === 'g' && cantidad >= 1000) {
    texto = `${redondear(cantidad / 1000)} kg`;
  } else {
    texto = `${redondear(cantidad)} ${unidad}`;
  }
  return multiplo > 1 ? `${multiplo} x ${texto}` : texto;
}

function aProducto(fila) {
  return {
    id: fila.id,
    nombre: fila.nombre,
    marca: fila.marca ?? null,
    tamano: formatearTamano(fila),
    precioMin: Number(fila.precio_min),
    cantidadComercios: Number(fila.cantidadComercios),
  };
}

// Un filtro ausente o en blanco no filtra; uno que queda vacío al normalizarse no coincide con nada.
function filtro(valor) {
  if (typeof valor !== 'string' || valor.trim() === '') {
    return null;
  }
  return shared.normalizarTexto(valor);
}

function leerPagina(valor) {
  if (valor === undefined) {
    return 1;
  }
  const pagina = typeof valor === 'string' && /^\d+$/.test(valor) ? Number(valor) : Number.NaN;
  return Number.isSafeInteger(pagina) && pagina >= 1 ? pagina : null;
}

function createProductosHandler({
  getPool: obtenerPool,
  getBusquedaConfig,
  getCorsConfig,
  logger,
}) {
  const respuestas = crearRespondedor({ getCorsConfig, logger });

  return async function handler(event, context) {
    const requestId = respuestas.idDePeticion(event, context);
    // Una configuración inválida no es un fallo de la base: la función falla (caso H3).
    const { umbralBusqueda, resultadosPorPagina } = await getBusquedaConfig();

    const parametros = event?.queryStringParameters ?? {};
    const termino = typeof parametros.q === 'string' ? parametros.q.trim() : '';
    if (termino.length < TERMINO_MINIMO || termino.length > TERMINO_MAXIMO) {
      return respuestas.mensaje(400, MENSAJE_TERMINO, requestId);
    }
    const pagina = leerPagina(parametros.page);
    if (pagina === null) {
      return respuestas.mensaje(400, MENSAJE_PAGINA, requestId);
    }

    const terminoNormalizado = shared.normalizarTexto(termino);
    const vacia = { productos: [], marcas: [], total: 0, pagina, porPagina: resultadosPorPagina };
    // Solo signos (p. ej. "%_'"): se tratan como espacios y no coinciden con nada (B9).
    if (terminoNormalizado === '') {
      return respuestas.json(200, vacia, requestId);
    }

    try {
      const pool = await obtenerPool();
      const { rows } = await pool.query(BUSCAR, [
        terminoNormalizado,
        filtro(parametros.marca),
        filtro(parametros.categoria),
        umbralBusqueda,
        resultadosPorPagina,
        String((pagina - 1) * resultadosPorPagina),
      ]);
      const [resultado] = rows;
      logger.info('Búsqueda de productos', { requestId, total: resultado.total, pagina });
      return respuestas.json(
        200,
        {
          productos: resultado.productos.map(aProducto),
          marcas: resultado.marcas,
          total: resultado.total,
          pagina,
          porPagina: resultadosPorPagina,
        },
        requestId,
      );
    } catch (error) {
      logger.error('Búsqueda de productos: base de datos no disponible', {
        requestId,
        error: logger.serializeError(error),
      });
      return respuestas.mensaje(503, MENSAJE_SERVICIO_NO_DISPONIBLE, requestId);
    }
  };
}

module.exports = {
  createProductosHandler,
  handler: createProductosHandler({
    getPool,
    getBusquedaConfig: shared.resolveBusquedaConfig,
    getCorsConfig: shared.getCorsConfig,
    logger: shared.logger,
  }),
};
