'use strict';

/**
 * [HU-04 F / NO VERIFICADO 4] `down` de la migración del índice (`1796900000000_publicacion-grupo-idx`):
 * subir, bajar y volver a subir, SOLO en `comparador_test` local. Nunca contra AWS ni `comparador_dev`.
 *
 * Mutan el esquema de `comparador_test` (quitan y recrean el índice), pero la prueba lo deja como lo
 * encontró. Las migraciones se corren como en `npm run db:migrate` (mismo `node-pg-migrate`, misma
 * carpeta) en un proceso hijo, porque `node-pg-migrate` es solo ESM y Jest no lo carga.
 */

const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { conBase, configuracionBase } = require('../../helpers/baseHu01');

const RAIZ = path.join(__dirname, '..', '..', '..');
const MIGRACION = '1796900000000_publicacion-grupo-idx';
const INDICE = 'publicacion_grupo_id_idx';

/** Corta antes de tocar nada si la conexión no es el PostgreSQL local de pruebas. */
function exigirBaseLocalDePruebas() {
  const { host, database } = configuracionBase();
  if (!['localhost', '127.0.0.1', '::1'].includes(host) || database !== 'comparador_test') {
    throw new Error(
      `Se niega a migrar: host=${host} base=${database} (solo local/comparador_test)`,
    );
  }
}

function entorno() {
  const { host, port, database, user, password, ssl } = configuracionBase();
  return {
    ...process.env,
    DB_HOST: host,
    DB_PORT: String(port),
    DB_NAME: database,
    DB_USER: user,
    DB_PASSWORD: password,
    DB_SSL: ssl ? 'true' : 'false',
  };
}

const SCRIPT_DOWN = `
const path = require('node:path');
const { buildConnectionConfig, getDbConfig } = require('@proyectogrupo4/shared');
import('node-pg-migrate').then(async ({ runner }) => {
  const bajadas = await runner({
    databaseUrl: buildConnectionConfig(getDbConfig()),
    dir: path.join(process.cwd(), 'db', 'migrations'),
    migrationsTable: 'pgmigrations',
    direction: 'down',
    count: 1,
    checkOrder: true,
    logger: { debug() {}, info() {}, warn() {}, error: console.error },
  });
  console.log(JSON.stringify(bajadas.map((m) => m.name)));
}).catch((error) => { console.error(error); process.exit(1); });
`;

function subir() {
  return spawnSync(process.execPath, ['db/migrate.js'], {
    cwd: RAIZ,
    env: entorno(),
    encoding: 'utf8',
  });
}

function bajarUna() {
  return spawnSync(process.execPath, ['-e', SCRIPT_DOWN], {
    cwd: RAIZ,
    env: entorno(),
    encoding: 'utf8',
  });
}

function estado() {
  return conBase(async (cliente) => {
    const { rows: indices } = await cliente.query(
      `SELECT i.indisvalid AS valido, i.indisready AS listo
         FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = $1`,
      [INDICE],
    );
    const { rows: migraciones } = await cliente.query('SELECT name FROM pgmigrations ORDER BY id');
    const { rows: filas } = await cliente.query('SELECT count(*)::int AS n FROM publicacion');
    const { rows: columna } = await cliente.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_name = 'publicacion' AND column_name = 'grupo_id'`,
    );
    return {
      indice: indices[0] ?? null,
      migraciones: migraciones.map(({ name }) => name),
      publicaciones: filas[0].n,
      hayColumnaGrupo: columna.length === 1,
    };
  });
}

describe('[HU-04 F] down de la migración del índice (comparador_test local)', () => {
  beforeAll(() => {
    exigirBaseLocalDePruebas();
    const resultado = subir();
    expect(resultado.status).toBe(0);
  });

  afterAll(() => {
    // Deja la base como estaba: con el índice.
    subir();
  });

  test('subir, bajar y volver a subir deja el índice como estaba y no toca datos ni otras migraciones', async () => {
    const inicial = await estado();
    expect(inicial.indice).toEqual({ valido: true, listo: true });
    expect(inicial.migraciones[inicial.migraciones.length - 1]).toBe(MIGRACION);

    // down: quita solo el índice y su registro
    const baja = bajarUna();
    expect(baja.status).toBe(0);
    expect(JSON.parse(baja.stdout.trim().split('\n').pop())).toEqual([MIGRACION]);
    const abajo = await estado();
    expect(abajo.indice).toBeNull();
    expect(abajo.migraciones).toEqual(inicial.migraciones.filter((n) => n !== MIGRACION));
    expect(abajo.publicaciones).toBe(inicial.publicaciones);
    expect(abajo.hayColumnaGrupo).toBe(true);

    // up otra vez: índice válido y registro de vuelta
    const sube = subir();
    expect(sube.status).toBe(0);
    const arriba = await estado();
    expect(arriba.indice).toEqual({ valido: true, listo: true });
    expect(arriba.migraciones).toEqual(inicial.migraciones);
    expect(arriba.publicaciones).toBe(inicial.publicaciones);
  });

  test('un segundo up no cambia nada (idempotente)', async () => {
    const antes = await estado();
    const resultado = subir();
    expect(resultado.status).toBe(0);
    expect(await estado()).toEqual(antes);
  });
});
