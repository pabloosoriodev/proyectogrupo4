'use strict';

/**
 * Contrato HU-02 v5, sección RG: `npm run db:reagrupar` (decisión 32).
 *
 * - `ejecutarReagrupar` corre el comando con las variables de base de `db:migrate` (las `DB_*` del
 *   `.env`), el JSON de `COMERCIOS_CONFIG_PATH` y `UMBRAL_SIMILITUD`, **siempre a través del proxy**
 *   de `proxyPostgres.js`, que solo deja pasar conexiones a `comparador_test`.
 * - El resto son lecturas de `comparador_test` y la siembra de grupos "de la v4" (RG1 y RG2): el
 *   TESTER junta en un mismo grupo publicaciones que la regla v5 separa.
 */

const { conBase, configuracionBase } = require('./baseHu01');
const { ejecutarScript } = require('./scrapeLocal');
const { iniciarProxyPostgres } = require('./proxyPostgres');
const { BASE_DE_PRUEBAS, VARIABLES } = require('../fixtures/hu01/contratoHu01');
const { VARIABLE_UMBRAL, COMANDO_REAGRUPAR } = require('../fixtures/hu02/contratoHu02');

/** Variables que podrían desviar la conexión fuera de `DB_HOST`/`DB_PORT`/`DB_NAME`. */
const QUITAR_CONEXION = Object.freeze([
  'DATABASE_URL',
  'PGHOST',
  'PGPORT',
  'PGUSER',
  'PGPASSWORD',
  'PGDATABASE',
  'DB_CREDENTIALS_PARAMETER',
]);

/**
 * @param {{rutaConfig: string, umbral?: string|number|null, entorno?: object, quitar?: string[],
 *   proxy?: object}} opciones `umbral: null` deja fuera `UMBRAL_SIMILITUD`; `proxy` son opciones
 *   extra de `iniciarProxyPostgres` (`antesDeEnviar`, `cortarEnTransaccionTrasEscritura`).
 * @returns {Promise<{ejecucion: object, proxy: object}>}
 */
async function ejecutarReagrupar({
  rutaConfig,
  umbral = '0.6',
  entorno = {},
  quitar = [],
  proxy: opcionesProxy = {},
}) {
  const base = configuracionBase();
  const proxy = await iniciarProxyPostgres({
    hostServidor: base.host,
    puertoServidor: base.port,
    ...opcionesProxy,
  });
  try {
    const ejecucion = await ejecutarScript(COMANDO_REAGRUPAR, {
      entorno: {
        DB_HOST: proxy.host,
        DB_PORT: String(proxy.puerto),
        DB_NAME: BASE_DE_PRUEBAS, // nunca comparador_dev; el proxy además lo exige
        DB_SSL: 'false',
        [VARIABLES.config]: rutaConfig,
        ...(umbral === null ? {} : { [VARIABLE_UMBRAL]: String(umbral) }),
        ...entorno,
      },
      quitar: [...QUITAR_CONEXION, ...(umbral === null ? [VARIABLE_UMBRAL] : []), ...quitar],
    });
    return { ejecucion, proxy };
  } finally {
    await proxy.cerrar();
  }
}

/**
 * Foto de **toda** `publicacion`: por id, su `grupo_id` y el resto de sus columnas (RG4).
 * @returns {Promise<Map<string, {grupo: string|null, columnas: object}>>}
 */
function fotoDePublicaciones() {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(
      `SELECT id::text AS id, grupo_id::text AS grupo, to_jsonb(p) - 'grupo_id' AS columnas
         FROM publicacion p ORDER BY id`,
    );
    return new Map(rows.map(({ id, grupo, columnas }) => [id, { grupo, columnas }]));
  });
}

/** Foto de toda `producto_grupo` (para "la base no cambia", RG8). */
function fotoDeGrupos() {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(
      'SELECT to_jsonb(g) AS fila FROM producto_grupo g ORDER BY id',
    );
    return rows.map(({ fila }) => fila);
  });
}

/** Ids de todos los grupos (texto). */
function idsDeGrupos() {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query('SELECT id::text AS id FROM producto_grupo ORDER BY id');
    return rows.map(({ id }) => id);
  });
}

/** Ids de los grupos sin ninguna publicación (RG3). */
function gruposSinPublicaciones() {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(
      `SELECT g.id::text AS id FROM producto_grupo g
        WHERE NOT EXISTS (SELECT 1 FROM publicacion p WHERE p.grupo_id = g.id) ORDER BY g.id`,
    );
    return rows.map(({ id }) => id);
  });
}

/** Cantidad de publicaciones con `grupo_id` nulo (en toda la tabla). */
function publicacionesSinGrupo() {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(
      'SELECT count(*)::int AS total FROM publicacion WHERE grupo_id IS NULL',
    );
    return rows[0].total;
  });
}

/**
 * Publicaciones de los comercios dados, con su url, nombre y grupo.
 * @returns {Promise<Array<{id: string, slug: string, url: string, nombre: string, grupo: string}>>}
 */
function publicacionesDe(slugs) {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(
      `SELECT p.id::text AS id, c.slug, p.url, p.nombre_original AS nombre,
              p.grupo_id::text AS grupo
         FROM publicacion p JOIN comercio c ON c.id = p.comercio_id
        WHERE c.slug = ANY($1) ORDER BY c.slug, p.url`,
      [slugs],
    );
    return rows;
  });
}

/**
 * Reparto en grupos de un conjunto de publicaciones, sin depender de los `id` de los grupos (RG2):
 * una lista ordenada de listas ordenadas de "slug|nombre".
 */
function reparto(publicaciones) {
  const porGrupo = new Map();
  for (const { slug, nombre, grupo } of publicaciones) {
    const clave = grupo === null ? `sin-grupo:${slug}|${nombre}` : grupo;
    porGrupo.set(clave, [...(porGrupo.get(clave) || []), `${slug}|${nombre}`]);
  }
  return [...porGrupo.values()]
    .map((miembros) => miembros.sort())
    .sort((a, b) => a.join('/').localeCompare(b.join('/')));
}

/**
 * Siembra grupos "de la v4": cada conjunto de ids de publicación pasa a compartir un grupo nuevo
 * (copia de los datos del grupo de su primera publicación). Después borra los grupos que quedaron
 * sin publicaciones. Solo en `comparador_test`.
 * @param {string[][]} conjuntos
 */
function sembrarGruposV4(conjuntos) {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query('SELECT current_database() AS base');
    if (rows[0].base !== BASE_DE_PRUEBAS) {
      throw new Error(`Se negó a sembrar: la conexión apunta a ${rows[0].base}`);
    }
    await cliente.query('BEGIN');
    try {
      for (const ids of conjuntos) {
        const { rows: nuevo } = await cliente.query(
          `INSERT INTO producto_grupo
             (nombre_display, marca_normalizada, tamano_valor, tamano_unidad, multiplo, variantes,
              resto_normalizado)
           SELECT g.nombre_display, g.marca_normalizada, g.tamano_valor, g.tamano_unidad,
                  g.multiplo, g.variantes, g.resto_normalizado
             FROM publicacion p JOIN producto_grupo g ON g.id = p.grupo_id
            WHERE p.id = $1
           RETURNING id`,
          [ids[0]],
        );
        if (nuevo.length !== 1) throw new Error(`La publicación ${ids[0]} no tiene grupo`);
        await cliente.query('UPDATE publicacion SET grupo_id = $1 WHERE id = ANY($2::bigint[])', [
          nuevo[0].id,
          ids,
        ]);
      }
      await cliente.query(
        `DELETE FROM producto_grupo g
          WHERE NOT EXISTS (SELECT 1 FROM publicacion p WHERE p.grupo_id = g.id)`,
      );
      await cliente.query('COMMIT');
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    }
  });
}

/**
 * Bloqueos de tabla que tiene la sesión del servidor detrás de `puertoCliente` (el
 * `client_port` de `pg_stat_activity`), sobre `publicacion` y `producto_grupo`.
 * @returns {Promise<{pid: number|null, bloqueos: Array<{tabla: string, modo: string}>}>}
 */
function bloqueosDeLaSesion(puertoCliente) {
  return conBase(async (cliente) => {
    const { rows: sesiones } = await cliente.query(
      'SELECT pid FROM pg_stat_activity WHERE client_port = $1 AND datname = $2',
      [puertoCliente, BASE_DE_PRUEBAS],
    );
    if (sesiones.length !== 1) return { pid: null, bloqueos: [] };
    const { pid } = sesiones[0];
    const { rows } = await cliente.query(
      `SELECT c.relname AS tabla, l.mode AS modo
         FROM pg_locks l JOIN pg_class c ON c.oid = l.relation
        WHERE l.pid = $1 AND l.locktype = 'relation' AND l.granted
          AND c.relname IN ('publicacion', 'producto_grupo')
        ORDER BY c.relname, l.mode`,
      [pid],
    );
    return { pid, bloqueos: rows };
  });
}

/**
 * Lee las dos tablas desde OTRA conexión con `lock_timeout` y `statement_timeout` cortos (lo que
 * hace la API: solo lee). Si la sesión del comando tuviera un bloqueo de tabla completa
 * (`ACCESS EXCLUSIVE`), esto fallaría por tiempo. Las escrituras no se prueban en paralelo: el
 * comando puede bloquear legítimamente las filas que está cambiando; para ellas basta el modo de
 * bloqueo de tabla de `bloqueosDeLaSesion`.
 */
function leerEnParalelo() {
  return conBase(async (cliente) => {
    await cliente.query("SET lock_timeout = '2s'");
    await cliente.query("SET statement_timeout = '4s'");
    await cliente.query('SELECT count(*) FROM publicacion');
    await cliente.query('SELECT count(*) FROM producto_grupo');
    return true;
  });
}

module.exports = {
  ejecutarReagrupar,
  fotoDePublicaciones,
  fotoDeGrupos,
  idsDeGrupos,
  gruposSinPublicaciones,
  publicacionesSinGrupo,
  publicacionesDe,
  reparto,
  sembrarGruposV4,
  bloqueosDeLaSesion,
  leerEnParalelo,
};
