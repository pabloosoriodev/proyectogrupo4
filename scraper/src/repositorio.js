// Escritura en PostgreSQL de HU-01 (ADR-0003): tablas `comercio` y `publicacion`; y de HU-02
// (ADR-0005): la agrupación en `producto_grupo`, dentro de la misma transacción.
const { crearAnalizador } = require('./agrupacion/normalizar');
const { agruparPublicaciones } = require('./agrupacion/agrupar');

// Caso B7 / decisión 5: crea o actualiza cada comercio configurado.
const UPSERT_COMERCIOS = `
  INSERT INTO comercio (slug, nombre, activo)
  SELECT * FROM unnest($1::text[], $2::text[], $3::boolean[])
  ON CONFLICT (slug) DO UPDATE SET nombre = EXCLUDED.nombre, activo = EXCLUDED.activo
  RETURNING id, slug
`;

// Casos B3 y F3: una fila por (comercio_id, url); si ya existe se actualizan precios y fecha.
// grupo_id no se toca (decisión 7 de HU-02: una publicación conserva su grupo). Lo que no aparece no se borra (caso B4, decisión 6).
const UPSERT_PUBLICACIONES = `
  INSERT INTO publicacion (
    comercio_id, nombre_original, nombre_normalizado, marca, categoria_origen, url,
    precio_regular, precio_oferta, fecha_captura
  )
  SELECT $1::integer, nombre, normalizado, marca, categoria, url, regular, oferta, fecha
  FROM unnest(
    $2::text[], $3::text[], $4::text[], $5::text[], $6::text[],
    $7::numeric[], $8::numeric[], $9::timestamptz[]
  ) AS fila(nombre, normalizado, marca, categoria, url, regular, oferta, fecha)
  ON CONFLICT (comercio_id, url) DO UPDATE SET
    nombre_original = EXCLUDED.nombre_original,
    nombre_normalizado = EXCLUDED.nombre_normalizado,
    marca = EXCLUDED.marca,
    categoria_origen = EXCLUDED.categoria_origen,
    precio_regular = EXCLUDED.precio_regular,
    precio_oferta = EXCLUDED.precio_oferta,
    fecha_captura = EXCLUDED.fecha_captura
`;

const aNumeric = (valor) => (valor === null ? null : valor.toFixed(2));

function crearRepositorio(pool) {
  async function guardarComercios(comercios) {
    const { rows } = await pool.query(UPSERT_COMERCIOS, [
      comercios.map((c) => c.slug),
      comercios.map((c) => c.nombre),
      comercios.map((c) => c.activo),
    ]);
    return new Map(rows.map((fila) => [fila.slug, fila.id]));
  }

  // Todo o nada por comercio (decisión 9 de HU-01 y 6 de HU-02): una sola transacción con todas
  // sus publicaciones y su agrupación. `agrupacion` = { umbral, diccionarios }.
  // Devuelve { gruposCreados, publicacionesAgrupadas }.
  async function guardarPublicaciones(comercioId, productos, agrupacion) {
    const analizador = crearAnalizador(agrupacion.diccionarios);
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query(UPSERT_PUBLICACIONES, [
        comercioId,
        productos.map((p) => p.nombreOriginal),
        productos.map(
          (p) =>
            analizador.analizar({ nombreOriginal: p.nombreOriginal, marca: p.marca })
              .nombreNormalizado,
        ),
        productos.map((p) => p.marca),
        productos.map((p) => p.categoriaOrigen),
        productos.map((p) => p.url),
        productos.map((p) => aNumeric(p.precioRegular)),
        productos.map((p) => aNumeric(p.precioOferta)),
        productos.map((p) => p.fechaCaptura.toISOString()),
      ]);
      const resumen = await agruparPublicaciones(cliente, {
        comercioId,
        analizador,
        umbral: agrupacion.umbral,
      });
      await cliente.query('COMMIT');
      return resumen;
    } catch (error) {
      try {
        await cliente.query('ROLLBACK');
      } catch {
        // La conexión ya está rota; el error original es el que importa.
      }
      throw error;
    } finally {
      cliente.release();
    }
  }

  return { guardarComercios, guardarPublicaciones };
}

module.exports = { crearRepositorio };
