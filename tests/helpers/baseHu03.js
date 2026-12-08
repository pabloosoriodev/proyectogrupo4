'use strict';

/**
 * Datos de prueba de HU-03 en `comparador_test`: los inserta el TESTER por `INSERT` (comercio,
 * categoria, producto_grupo y publicacion) con el usuario dueño (`DB_USER`); la API los lee con su
 * usuario de solo lectura. No crea tablas ni extensiones.
 */

const { conBase, borrarDatosDe } = require('./baseHu01');
const { SLUGS, BASE_DE_PRUEBAS } = require('../fixtures/hu01/contratoHu01');
const { exigirUsuariosDeploy01 } = require('./baseDeploy01');

const SLUG_INACTIVO = 'inactivo-prueba';

/** Normalización del contrato (B): minúsculas, sin tildes, signos como espacio, espacios simples. */
function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Qué le falta a `comparador_test` para las pruebas de HU-03 (vacío = nada). */
function faltantesHu03() {
  return conBase(async (cliente) => {
    const faltan = [];
    const { rows: tablas } = await cliente.query(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name = ANY($1)`,
      [['comercio', 'publicacion', 'producto_grupo', 'categoria']],
    );
    const existentes = tablas.map(({ table_name: nombre }) => nombre);
    for (const tabla of ['comercio', 'publicacion', 'producto_grupo', 'categoria']) {
      if (!existentes.includes(tabla)) faltan.push(`tabla ${tabla}`);
    }
    const { rows: columnas } = await cliente.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'producto_grupo'
          AND column_name IN ('categoria_id', 'marca_display')`,
    );
    for (const columna of ['categoria_id', 'marca_display']) {
      if (!columnas.some(({ column_name: nombre }) => nombre === columna)) {
        faltan.push(`columna producto_grupo.${columna}`);
      }
    }
    const { rows: extensiones } = await cliente.query(
      "SELECT extname FROM pg_extension WHERE extname IN ('pg_trgm', 'unaccent')",
    );
    for (const extension of ['pg_trgm', 'unaccent']) {
      if (!extensiones.some(({ extname }) => extname === extension))
        faltan.push(`extensión ${extension}`);
    }
    return faltan;
  });
}

/**
 * Corta la suite con un mensaje claro si falta la migración de HU-03 o los usuarios de la API:
 * esas pruebas quedan NO EJECUTADAS (encargo, punto 5). El TESTER no crea nada.
 */
async function exigirBaseHu03() {
  let faltan;
  try {
    faltan = await faltantesHu03();
  } catch (error) {
    throw new Error(
      `NO EJECUTADA: no se pudo usar la base de pruebas ${BASE_DE_PRUEBAS} ` +
        `(${error.message || error.code || 'sin conexión'}).`,
    );
  }
  if (faltan.length) {
    throw new Error(
      `NO EJECUTADA: a ${BASE_DE_PRUEBAS} le falta ${faltan.join(', ')} ` +
        '(la migración de HU-03 no está aplicada ahí).',
    );
  }
  await exigirUsuariosDeploy01();
}

/** Sin datos de los comercios de prueba, sin grupos sueltos y sin categorías sin usar. */
async function limpiarHu03() {
  await borrarDatosDe([...SLUGS, SLUG_INACTIVO]);
  await conBase(async (cliente) => {
    const { rows } = await cliente.query('SELECT current_database() AS base');
    if (rows[0].base !== BASE_DE_PRUEBAS) {
      throw new Error(`Se negó a borrar: la conexión apunta a ${rows[0].base}`);
    }
    await cliente.query(
      `DELETE FROM producto_grupo g
        WHERE NOT EXISTS (SELECT 1 FROM publicacion p WHERE p.grupo_id = g.id)`,
    );
    await cliente.query(
      `DELETE FROM categoria c
        WHERE NOT EXISTS (SELECT 1 FROM producto_grupo g WHERE g.categoria_id = c.id)`,
    );
  });
}

const COMERCIOS_DE_PRUEBA = [
  { slug: 'wong', nombre: 'Wong', activo: true },
  { slug: 'plaza-vea', nombre: 'Plaza Vea', activo: true },
  { slug: 'metro', nombre: 'Metro', activo: true },
];

/**
 * Inserta comercios, categorías, grupos y publicaciones.
 * @param {object} datos
 * @param {Array<{slug: string, nombre: string, activo: boolean}>} [datos.comercios]
 * @param {Array<{
 *   nombre: string, marca?: string|null, tamanoValor?: number|null, tamanoUnidad?: string|null,
 *   multiplo?: number, categoria?: string|null,
 *   publicaciones?: Array<{comercio?: string, regular: number, oferta?: number|null, horasAtras?: number,
 *     fecha?: string (ISO, pisa a horasAtras), url?: string}>
 * }>} datos.grupos  `marca` es la marca para mostrar (`marca_display`); la normalizada se deriva.
 *   Sin `publicaciones`, el grupo queda sin ninguna. Sin `categoria`, `categoria_id` nulo.
 * @returns {Promise<Record<string, string>>} id (texto) de cada grupo por `nombre`
 */
async function sembrar({ comercios = COMERCIOS_DE_PRUEBA, grupos = [] }) {
  return conBase(async (cliente) => {
    await cliente.query('BEGIN');
    try {
      const comercioId = {};
      for (const comercio of comercios) {
        const { rows } = await cliente.query(
          `INSERT INTO comercio (slug, nombre, activo) VALUES ($1, $2, $3)
             ON CONFLICT (slug) DO UPDATE SET nombre = EXCLUDED.nombre, activo = EXCLUDED.activo
             RETURNING id`,
          [comercio.slug, comercio.nombre, comercio.activo],
        );
        comercioId[comercio.slug] = rows[0].id;
      }
      const categoriaId = {};
      for (const nombre of new Set(grupos.map((g) => g.categoria).filter(Boolean))) {
        const { rows } = await cliente.query(
          `INSERT INTO categoria (nombre, nombre_normalizado) VALUES ($1, $2)
             ON CONFLICT (nombre_normalizado) DO UPDATE SET nombre = EXCLUDED.nombre
             RETURNING id`,
          [nombre, normalizar(nombre)],
        );
        categoriaId[nombre] = rows[0].id;
      }
      const ids = {};
      let contador = 0;
      for (const grupo of grupos) {
        const { rows } = await cliente.query(
          `INSERT INTO producto_grupo
             (nombre_display, marca_normalizada, tamano_valor, tamano_unidad, multiplo, variantes,
              resto_normalizado, categoria_id, marca_display)
           VALUES ($1, $2, $3, $4, $5, '', $6, $7, $8) RETURNING id`,
          [
            grupo.nombre,
            grupo.marca ? normalizar(grupo.marca) : null,
            grupo.tamanoValor ?? null,
            grupo.tamanoUnidad ?? null,
            grupo.multiplo ?? 1,
            normalizar(grupo.nombre),
            grupo.categoria ? categoriaId[grupo.categoria] : null,
            grupo.marca ?? null,
          ],
        );
        const grupoId = rows[0].id;
        ids[grupo.nombre] = String(grupoId);
        for (const publicacion of grupo.publicaciones || []) {
          contador += 1;
          const slug = publicacion.comercio || 'wong';
          await cliente.query(
            `INSERT INTO publicacion
               (comercio_id, grupo_id, nombre_original, nombre_normalizado, marca, categoria_origen,
                url, precio_regular, precio_oferta, fecha_captura)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($11::timestamptz, now() - ($10 * interval '1 hour')))`,
            [
              comercioId[slug],
              grupoId,
              grupo.nombre,
              normalizar(grupo.nombre),
              grupo.marca ?? null,
              grupo.categoria ? `/${grupo.categoria}/` : null,
              publicacion.url ?? `https://${slug}.prueba.test/p/${grupoId}-${contador}`,
              publicacion.regular,
              publicacion.oferta ?? null,
              publicacion.horasAtras ?? 0,
              publicacion.fecha ?? null,
            ],
          );
        }
      }
      await cliente.query('COMMIT');
      return ids;
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    }
  });
}

/** `similarity` y `word_similarity` de `pg_trgm` entre un término y un texto (B7). */
function similitudes(termino, texto) {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(
      `SELECT similarity($1, $2)::float8 AS similarity,
              word_similarity($1, $2)::float8 AS word_similarity`,
      [termino, texto],
    );
    return rows[0];
  });
}

module.exports = {
  normalizar,
  faltantesHu03,
  exigirBaseHu03,
  limpiarHu03,
  sembrar,
  similitudes,
  COMERCIOS_DE_PRUEBA,
};
