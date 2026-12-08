'use strict';

/**
 * Lectura de `publicacion` y `producto_grupo` (interfaz observable 2 del contrato HU-02) en la
 * base de pruebas `comparador_test`. No crea tablas ni extensiones: solo lee, inserta filas de
 * `producto_grupo` para preparar el caso G8 y borra datos de los comercios de prueba.
 */

const { conBase, borrarDatosDe } = require('./baseHu01');
const {
  SLUGS,
  TABLA_COMERCIO,
  TABLA_PUBLICACION,
  BASE_DE_PRUEBAS,
} = require('../fixtures/hu01/contratoHu01');
const {
  TABLA_GRUPO,
  COLUMNA_NOMBRE_NORMALIZADO,
  EXTENSION_TRIGRAMAS,
} = require('../fixtures/hu02/contratoHu02');

/** Qué le falta a `comparador_test` para las pruebas de HU-02 (vacío = nada). */
function faltantesHu02() {
  return conBase(async (cliente) => {
    const faltan = [];
    const { rows: tablas } = await cliente.query(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name = ANY($1)`,
      [[TABLA_COMERCIO, TABLA_PUBLICACION, TABLA_GRUPO]],
    );
    const existentes = tablas.map(({ table_name: nombre }) => nombre);
    for (const tabla of [TABLA_COMERCIO, TABLA_PUBLICACION, TABLA_GRUPO]) {
      if (!existentes.includes(tabla)) faltan.push(`tabla ${tabla}`);
    }
    const { rows: columnas } = await cliente.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2`,
      [TABLA_PUBLICACION, COLUMNA_NOMBRE_NORMALIZADO],
    );
    if (!columnas.length) faltan.push(`columna ${TABLA_PUBLICACION}.${COLUMNA_NOMBRE_NORMALIZADO}`);
    const { rows: extensiones } = await cliente.query(
      'SELECT 1 FROM pg_extension WHERE extname = $1',
      [EXTENSION_TRIGRAMAS],
    );
    if (!extensiones.length) faltan.push(`extensión ${EXTENSION_TRIGRAMAS}`);
    return faltan;
  });
}

/** Borra los grupos a los que ya no apunta ninguna publicación (solo en la base de pruebas). */
async function borrarGruposHuerfanos(cliente) {
  await cliente.query(
    `DELETE FROM ${TABLA_GRUPO} g
      WHERE NOT EXISTS (SELECT 1 FROM ${TABLA_PUBLICACION} p WHERE p.grupo_id = g.id)`,
  );
}

/** Sin filas de los comercios de prueba ni grupos sueltos: cada prueba parte de un estado conocido. */
async function partirDeBaseLimpiaHu02() {
  await borrarDatosDe([...SLUGS]);
  await conBase(async (cliente) => {
    const { rows } = await cliente.query('SELECT current_database() AS base');
    if (rows[0].base !== BASE_DE_PRUEBAS) {
      throw new Error(`Se negó a borrar: la conexión apunta a ${rows[0].base}`);
    }
    await borrarGruposHuerfanos(cliente);
  });
}

const COLUMNAS_PUBLICACION_CON_GRUPO = `
  p.id, p.comercio_id, p.grupo_id, p.nombre_original, p.nombre_normalizado, p.marca, p.url,
  p.precio_regular::text AS precio_regular, p.precio_oferta::text AS precio_oferta,
  p.fecha_captura,
  g.nombre_display, g.marca_normalizada, g.tamano_valor::float8 AS tamano_valor,
  g.tamano_unidad, g.multiplo::int AS multiplo, g.variantes, g.resto_normalizado`;

/** Filas de `publicacion` de un comercio con los datos de su grupo, ordenadas por url. */
function publicacionesConGrupo(slug) {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(
      `SELECT ${COLUMNAS_PUBLICACION_CON_GRUPO}
         FROM ${TABLA_PUBLICACION} p
         JOIN ${TABLA_COMERCIO} c ON c.id = p.comercio_id
         LEFT JOIN ${TABLA_GRUPO} g ON g.id = p.grupo_id
        WHERE c.slug = $1
        ORDER BY p.url`,
      [slug],
    );
    return rows;
  });
}

/** La publicación de un comercio con ese `nombre_original` (error si no hay exactamente una). */
async function publicacionPorNombre(slug, nombre) {
  const filas = (await publicacionesConGrupo(slug)).filter(
    (fila) => fila.nombre_original === nombre,
  );
  if (filas.length !== 1) {
    throw new Error(`Se esperaba una publicación "${nombre}" en ${slug} y hay ${filas.length}`);
  }
  return filas[0];
}

/** Cantidad de filas de `producto_grupo`. */
function contarGrupos() {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(`SELECT count(*)::int AS total FROM ${TABLA_GRUPO}`);
    return rows[0].total;
  });
}

/** Ids de todos los grupos, ordenados. */
function idsDeGrupos() {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(`SELECT id FROM ${TABLA_GRUPO} ORDER BY id`);
    return rows.map(({ id }) => String(id));
  });
}

/** `similarity()` de `pg_trgm` entre dos textos, en la base de pruebas. */
function similitud(a, b) {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query('SELECT similarity($1, $2)::float8 AS valor', [a, b]);
    return rows[0].valor;
  });
}

/**
 * Deja las publicaciones de un comercio como las dejó HU-01: sin `grupo_id` ni
 * `nombre_normalizado`, y sin grupos sueltos (caso R5).
 */
function dejarComoHu01(slug) {
  return conBase(async (cliente) => {
    await cliente.query(
      `UPDATE ${TABLA_PUBLICACION} SET grupo_id = NULL, ${COLUMNA_NOMBRE_NORMALIZADO} = NULL
        WHERE comercio_id IN (SELECT id FROM ${TABLA_COMERCIO} WHERE slug = $1)`,
      [slug],
    );
    await borrarGruposHuerfanos(cliente);
  });
}

/**
 * Inserta grupos ya existentes (preparación del caso G8). Devuelve sus ids en el orden dado.
 * @param {Array<{nombreDisplay: string, marca: string|null, tamanoValor: number|null,
 *   tamanoUnidad: string|null, multiplo?: number, variantes?: string, resto: string}>} grupos
 */
function insertarGrupos(grupos) {
  return conBase(async (cliente) => {
    const ids = [];
    for (const grupo of grupos) {
      const { rows } = await cliente.query(
        `INSERT INTO ${TABLA_GRUPO}
           (nombre_display, marca_normalizada, tamano_valor, tamano_unidad, multiplo, variantes,
            resto_normalizado)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          grupo.nombreDisplay,
          grupo.marca,
          grupo.tamanoValor,
          grupo.tamanoUnidad,
          grupo.multiplo ?? 1,
          grupo.variantes ?? '',
          grupo.resto,
        ],
      );
      ids.push(String(rows[0].id));
    }
    return ids;
  });
}

/** Columnas de `producto_grupo` (nombre) para revisar que no hay `categoria_id` (I1). */
function columnasDeGrupo() {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(
      `SELECT column_name AS nombre FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = $1`,
      [TABLA_GRUPO],
    );
    return rows.map(({ nombre }) => nombre);
  });
}

module.exports = {
  faltantesHu02,
  partirDeBaseLimpiaHu02,
  publicacionesConGrupo,
  publicacionPorNombre,
  contarGrupos,
  idsDeGrupos,
  similitud,
  dejarComoHu01,
  insertarGrupos,
  columnasDeGrupo,
};
