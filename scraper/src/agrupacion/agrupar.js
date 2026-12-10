const { limpiar, variantesCompatibles } = require('./normalizar');

// Agrupación al guardar (HU-02, ADR-0005): asigna un producto_grupo a las publicaciones de un
// comercio que aún no tienen. Corre dentro de la transacción del repositorio (decisión 6), así que
// un fallo deja intactas las publicaciones y los grupos del comercio (caso R1).

// Clave del bloqueo de aplicación que serializa la agrupación entre comercios: sin él, dos
// comercios en paralelo no verían los grupos que el otro aún no confirmó y duplicarían grupos.
const CLAVE_BLOQUEO_AGRUPACION = '7300201';
// Espera entre intentos de tomar el bloqueo (la espera se hace aquí, no en la base, para no chocar
// con el tiempo máximo por consulta del pool).
const ESPERA_BLOQUEO_MS = 50;

const SELECT_SIN_GRUPO = `
  SELECT id, nombre_original, marca, categoria_origen
  FROM publicacion
  WHERE comercio_id = $1 AND grupo_id IS NULL
  ORDER BY id
`;

// Pasos 5 y 6 del contrato en la base: mismas claves duras y, según el resto, similitud
// estrictamente mayor que el umbral (ambos con contenido) o ambos vacíos con marca. Las variantes
// (decisión 30) y la regla de palabras y números (decisión 28) se aplican en elegirCandidato.
const SELECT_CANDIDATOS = `
  SELECT id, variantes, resto_normalizado, similarity(resto_normalizado, $5::text) AS similitud
  FROM producto_grupo
  WHERE marca_normalizada IS NOT DISTINCT FROM $1::text
    AND tamano_valor IS NOT DISTINCT FROM $2::numeric
    AND tamano_unidad IS NOT DISTINCT FROM $3::text
    AND multiplo = $4::integer
    AND (
      ($5::text = '' AND resto_normalizado = '' AND $1::text IS NOT NULL)
      OR (
        $5::text <> '' AND resto_normalizado <> ''
        AND similarity(resto_normalizado, $5::text) > $6::real
      )
    )
`;

/**
 * Pasos 5 a 7 sobre candidatos que ya cumplen las claves duras, la regla del resto vacío y el
 * umbral: descarta variantes incompatibles (decisión 30) y, con restos con contenido, los que no
 * tienen las mismas palabras y números (decisión 28). Gana la mayor similitud y, en empate, el
 * menor id. `candidatos` = [{ id, variantes, restoNormalizado, similitud }]. Devuelve el id o null.
 */
function elegirCandidato(analisis, candidatos, analizador) {
  const firmaProducto =
    analisis.restoNormalizado === '' ? null : analizador.firma(analisis.restoNormalizado);
  let mejor = null;
  for (const candidato of candidatos) {
    if (!variantesCompatibles(analisis.variantes, candidato.variantes)) {
      continue;
    }
    if (firmaProducto !== null && analizador.firma(candidato.restoNormalizado) !== firmaProducto) {
      continue;
    }
    // Con los dos restos vacíos todas las similitudes son iguales: decide el menor id.
    const similitud = Number(candidato.similitud) || 0;
    const id = BigInt(candidato.id);
    if (
      mejor === null ||
      similitud > mejor.similitud ||
      (similitud === mejor.similitud && id < mejor.id)
    ) {
      mejor = { id, similitud, valor: candidato.id };
    }
  }
  return mejor === null ? null : mejor.valor;
}

const INSERT_GRUPO = `
  INSERT INTO producto_grupo (
    nombre_display, marca_normalizada, tamano_valor, tamano_unidad, multiplo, variantes,
    resto_normalizado, categoria_id, marca_display
  )
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
  RETURNING id
`;

// HU-03 (I5): la categoría de un grupo nuevo es el primer nivel del camino de la publicación que lo
// crea; si no existe se crea. El DO UPDATE sin cambios solo hace que RETURNING devuelva el id.
const UPSERT_CATEGORIA = `
  INSERT INTO categoria (nombre, nombre_normalizado)
  VALUES ($1, $2)
  ON CONFLICT (nombre_normalizado) DO UPDATE SET nombre = categoria.nombre
  RETURNING id
`;

const UPDATE_PUBLICACIONES = `
  UPDATE publicacion AS p
  SET grupo_id = d.grupo_id, nombre_normalizado = d.nombre_normalizado
  FROM unnest($1::bigint[], $2::bigint[], $3::text[]) AS d(id, grupo_id, nombre_normalizado)
  WHERE p.id = d.id
`;

// "/Lácteos/Leches/Leche Evaporada/" -> "Lácteos"; sin camino, null.
function primerNivel(categoriaOrigen) {
  const nivel = (categoriaOrigen ?? '').split('/').find((parte) => parte.trim() !== '');
  return nivel === undefined ? null : nivel.trim();
}

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function tomarBloqueo(cliente) {
  for (;;) {
    const { rows } = await cliente.query('SELECT pg_try_advisory_xact_lock($1::bigint) AS ok', [
      CLAVE_BLOQUEO_AGRUPACION,
    ]);
    if (rows[0].ok) {
      return;
    }
    await esperar(ESPERA_BLOQUEO_MS);
  }
}

/**
 * Agrupa las publicaciones del comercio sin grupo. `cliente` es la conexión con la transacción
 * abierta. Devuelve { gruposCreados, publicacionesAgrupadas }.
 */
async function agruparPublicaciones(cliente, { comercioId, analizador, umbral }) {
  await tomarBloqueo(cliente);
  const categorias = new Map();
  async function categoriaId(categoriaOrigen) {
    const nombre = primerNivel(categoriaOrigen);
    const normalizado = nombre === null ? '' : limpiar(nombre);
    if (normalizado === '') {
      return null;
    }
    if (!categorias.has(normalizado)) {
      const { rows } = await cliente.query(UPSERT_CATEGORIA, [nombre, normalizado]);
      categorias.set(normalizado, rows[0].id);
    }
    return categorias.get(normalizado);
  }
  const { rows: pendientes } = await cliente.query(SELECT_SIN_GRUPO, [comercioId]);

  let gruposCreados = 0;
  const ids = [];
  const gruposAsignados = [];
  const nombres = [];
  for (const publicacion of pendientes) {
    const analisis = analizador.analizar({
      nombreOriginal: publicacion.nombre_original,
      marca: publicacion.marca,
    });
    const claves = [
      analisis.marcaNormalizada,
      analisis.tamanoValor,
      analisis.tamanoUnidad,
      analisis.multiplo,
      analisis.variantes,
    ];
    const { rows: filasCandidatos } = await cliente.query(SELECT_CANDIDATOS, [
      ...claves.slice(0, 4),
      analisis.restoNormalizado,
      umbral,
    ]);
    const candidatos = filasCandidatos.map((fila) => ({
      id: fila.id,
      variantes: fila.variantes,
      restoNormalizado: fila.resto_normalizado,
      similitud: fila.similitud,
    }));
    let grupoId = elegirCandidato(analisis, candidatos, analizador);
    if (grupoId === null) {
      const { rows } = await cliente.query(INSERT_GRUPO, [
        publicacion.nombre_original,
        ...claves,
        analisis.restoNormalizado,
        await categoriaId(publicacion.categoria_origen),
        publicacion.marca?.trim() || null,
      ]);
      grupoId = rows[0].id;
      gruposCreados += 1;
    }
    ids.push(publicacion.id);
    gruposAsignados.push(grupoId);
    nombres.push(analisis.nombreNormalizado);
  }

  if (ids.length > 0) {
    await cliente.query(UPDATE_PUBLICACIONES, [ids, gruposAsignados, nombres]);
  }
  return { gruposCreados, publicacionesAgrupadas: ids.length };
}

module.exports = {
  agruparPublicaciones,
  elegirCandidato,
  tomarBloqueo,
  primerNivel,
  UPSERT_CATEGORIA,
  INSERT_GRUPO,
};
