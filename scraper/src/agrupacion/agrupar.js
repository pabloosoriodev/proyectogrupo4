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
  SELECT id, nombre_original, marca
  FROM publicacion
  WHERE comercio_id = $1 AND grupo_id IS NULL
  ORDER BY id
`;

// Pasos 5 a 7 del contrato: mismas claves duras y variantes; según el resto, similitud estrictamente
// mayor que el umbral (ambos con contenido) o ambos vacíos con marca. Gana la mayor similitud y,
// en empate, el menor id.
const SELECT_CANDIDATO = `
  SELECT id
  FROM producto_grupo
  WHERE marca_normalizada IS NOT DISTINCT FROM $1::text
    AND tamano_valor IS NOT DISTINCT FROM $2::numeric
    AND tamano_unidad IS NOT DISTINCT FROM $3::text
    AND multiplo = $4::integer
    AND variantes = $5::text
    AND (
      ($6::text = '' AND resto_normalizado = '' AND $1::text IS NOT NULL)
      OR (
        $6::text <> '' AND resto_normalizado <> ''
        AND similarity(resto_normalizado, $6::text) > $7::real
      )
    )
  ORDER BY similarity(resto_normalizado, $6::text) DESC, id ASC
  LIMIT 1
`;

const INSERT_GRUPO = `
  INSERT INTO producto_grupo (
    nombre_display, marca_normalizada, tamano_valor, tamano_unidad, multiplo, variantes,
    resto_normalizado
  )
  VALUES ($1, $2, $3, $4, $5, $6, $7)
  RETURNING id
`;

const UPDATE_PUBLICACIONES = `
  UPDATE publicacion AS p
  SET grupo_id = d.grupo_id, nombre_normalizado = d.nombre_normalizado
  FROM unnest($1::bigint[], $2::bigint[], $3::text[]) AS d(id, grupo_id, nombre_normalizado)
  WHERE p.id = d.id
`;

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
    const { rows: candidatos } = await cliente.query(SELECT_CANDIDATO, [
      ...claves,
      analisis.restoNormalizado,
      umbral,
    ]);
    let grupoId;
    if (candidatos.length > 0) {
      grupoId = candidatos[0].id;
    } else {
      const { rows } = await cliente.query(INSERT_GRUPO, [
        publicacion.nombre_original,
        ...claves,
        analisis.restoNormalizado,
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

module.exports = { agruparPublicaciones };
