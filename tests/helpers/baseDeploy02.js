'use strict';

/**
 * Arnés de DEPLOY-02: ejecuta `db/setup-aws.sql` con `psql` contra el PostgreSQL local y observa los
 * permisos resultantes. Nunca se llama a AWS.
 *
 * - Dos arneses para llegar a `psql`, con el script siempre por la entrada estándar:
 *   - **Docker** (por defecto, como siempre): el `psql` del contenedor local (`docker exec`). El
 *     socket del contenedor es de confianza (sin contraseña).
 *   - **Nativo:** si `DEPLOY02_PSQL` tiene la ruta de un `psql` (por ejemplo
 *     `C:/Program Files/PostgreSQL/16/bin/psql.exe`), se conecta por TCP a `DB_HOST`/`DB_PORT`. La
 *     contraseña de `postgres` llega SOLO del entorno (`DEPLOY02_PGPASSWORD` o `PGPASSWORD`); los
 *     roles del arnés (`deploy02_maestro`, `deploy02_sin_permisos`) reciben una contraseña
 *     aleatoria por corrida. Ninguna contraseña va a la línea de comandos ni a archivos.
 * - Decisión 6: el "maestro" es un rol `CREATEROLE` sin superusuario (`deploy02_maestro`), dueño de
 *   una base nueva, como lo es `comparador_admin` en RDS. `postgres` solo prepara y limpia.
 *   Además lleva `CREATEDB`, como el maestro de RDS: PostgreSQL exige `CREATEDB` para
 *   `ALTER DATABASE … OWNER TO` (decisión 2): contrato v2.1, decisión 6. Es el único maestro de
 *   las pruebas que crean roles (`deploy02_sin_permisos` solo se usa para provocar un error en A5).
 * - Cada archivo de pruebas trabaja en SU base temporal (`comparador_deploy02_*`), nunca en
 *   `comparador_test` ni `comparador_dev`: el script traspasa la propiedad de la base (decisión 2).
 * - Los roles son del cluster: al terminar se borran los que no existían y se devuelven a su
 *   contraseña de `.env` los que sí (ver `informes/TESTER-DEPLOY-02.md`).
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { leerDotEnv } = require('./apiLocal');
const { ejecutarScript } = require('./scrapeLocal');
const {
  ARCHIVO_SCRIPT,
  USUARIOS,
  VARIABLES_CONTRASENA,
  VARIABLE_BASE,
} = require('../fixtures/deploy02/contratoDeploy02');

const RAIZ_REPO = path.resolve(__dirname, '..', '..');
const RUTA_SCRIPT = path.join(RAIZ_REPO, ARCHIVO_SCRIPT);
const CONTENEDOR = process.env.DEPLOY02_CONTENEDOR || 'comparador-pg-test';
const MAESTRO = 'deploy02_maestro';
const SIN_PERMISOS = 'deploy02_sin_permisos';
const MARCA = 'creado por las pruebas de DEPLOY-02';
const ROLES = Object.values(USUARIOS);
const CLAVE_MIGRACIONES = `m${crypto.randomBytes(9).toString('hex')}`;

// Arnés nativo (ver la cabecera). Sin DEPLOY02_PSQL, todo sigue como siempre (Docker).
const PSQL_NATIVO = process.env.DEPLOY02_PSQL || '';
const CLAVES_DEL_ARNES = Object.freeze({
  [MAESTRO]: `a${crypto.randomBytes(12).toString('hex')}`,
  [SIN_PERMISOS]: `a${crypto.randomBytes(12).toString('hex')}`,
});

/** Contraseña con la que el `psql` nativo entra como `usuario` (nunca se escribe en archivos). */
function claveNativa(usuario) {
  if (usuario === 'postgres') return process.env.DEPLOY02_PGPASSWORD || process.env.PGPASSWORD;
  if (CLAVES_DEL_ARNES[usuario]) return CLAVES_DEL_ARNES[usuario];
  return undefined;
}

function destinoNativo() {
  const env = { ...leerDotEnv(), ...process.env };
  return { host: env.DB_HOST, port: String(env.DB_PORT) };
}

function psql({ usuario, base = 'postgres', entrada, args = [] }) {
  let resultado;
  if (PSQL_NATIVO) {
    const { host, port } = destinoNativo();
    const env = { ...process.env, PGCLIENTENCODING: 'UTF8' };
    delete env.PGPASSWORD;
    const clave = claveNativa(usuario);
    if (clave) env.PGPASSWORD = clave;
    resultado = spawnSync(
      PSQL_NATIVO,
      ['-X', '-w', '-h', host, '-p', port, '-U', usuario, '-d', base, ...args],
      { input: entrada, encoding: 'utf8', timeout: 90000, env },
    );
  } else {
    resultado = spawnSync(
      'docker',
      ['exec', '-i', CONTENEDOR, 'psql', '-X', '-U', usuario, '-d', base, ...args],
      { input: entrada, encoding: 'utf8', timeout: 90000 },
    );
  }
  if (resultado.error) throw resultado.error;
  return { codigo: resultado.status, salida: `${resultado.stdout || ''}${resultado.stderr || ''}` };
}

/** Ejecuta SQL como `postgres` y corta si falla. */
function admin(sql, base = 'postgres') {
  const r = psql({
    usuario: 'postgres',
    base,
    entrada: sql,
    args: ['-q', '-v', 'ON_ERROR_STOP=1'],
  });
  if (r.codigo !== 0) throw new Error(`SQL de preparación falló: ${r.salida}`);
}

/** Evalúa una expresión SQL que devuelve json (o un valor simple), como `postgres`. */
function adminJson(expresion, base = 'postgres') {
  const r = psql({
    usuario: 'postgres',
    base,
    entrada: `SELECT to_json((${expresion}))::text;`,
    args: ['-At', '-v', 'ON_ERROR_STOP=1'],
  });
  if (r.codigo !== 0) throw new Error(`Consulta falló: ${r.salida}`);
  return JSON.parse(r.salida.trim());
}

const literal = (valor) => `'${String(valor).replace(/'/g, "''")}'`;

/** Contraseñas de los tres usuarios: las de `.env` para API y scraper (no se cambian), una propia para migraciones. */
function claves() {
  const env = { ...leerDotEnv(), ...process.env };
  return {
    api: env.DB_API_PASSWORD,
    scraper: env.DB_SCRAPER_PASSWORD,
    migraciones: CLAVE_MIGRACIONES,
  };
}

function configuracionDeConexion(base) {
  const env = { ...leerDotEnv(), ...process.env };
  return {
    host: env.DB_HOST,
    port: Number(env.DB_PORT),
    database: base,
    ssl: false,
    connectionTimeoutMillis: Number(env.DB_CONNECT_TIMEOUT_MS || 5000),
  };
}

/** Falla con un mensaje claro si falta algo del arnés (esas pruebas quedan NO EJECUTADAS). */
function exigirArnes() {
  if (PSQL_NATIVO) {
    if (!claveNativa('postgres')) {
      throw new Error(
        'NO EJECUTADA: arnés nativo (DEPLOY02_PSQL) sin la contraseña de postgres: defina ' +
          'DEPLOY02_PGPASSWORD o PGPASSWORD en el entorno (nunca en archivos).',
      );
    }
    let sonda;
    try {
      sonda = psql({ usuario: 'postgres', entrada: 'SELECT 1;', args: ['-At'] });
    } catch (error) {
      sonda = { codigo: -1, salida: String(error) };
    }
    if (sonda.codigo !== 0) {
      throw new Error(
        `NO EJECUTADA: no se pudo usar el psql nativo "${PSQL_NATIVO}" como postgres (${sonda.salida.trim()}).`,
      );
    }
  } else {
    const sonda = spawnSync(
      'docker',
      ['exec', '-i', CONTENEDOR, 'psql', '-X', '-U', 'postgres', '-Atc', 'SELECT 1'],
      { encoding: 'utf8' },
    );
    if (sonda.status !== 0) {
      throw new Error(
        `NO EJECUTADA: no se pudo usar psql del contenedor "${CONTENEDOR}" (${sonda.stderr || sonda.error}).`,
      );
    }
  }
  const { api, scraper } = claves();
  if (!api || !scraper) {
    throw new Error(
      'NO EJECUTADA: faltan DB_API_PASSWORD y DB_SCRAPER_PASSWORD en .env o en el entorno.',
    );
  }
  if (!fs.existsSync(RUTA_SCRIPT)) {
    throw new Error(`NO EJECUTADA: todavía no existe ${ARCHIVO_SCRIPT} (lo entrega el DEV).`);
  }
}

/** Roles de los tres que ya existían en el cluster antes de las pruebas (y no son restos de ellas). */
function existentes() {
  return adminJson(
    `SELECT coalesce(json_agg(rolname), '[]'::json) FROM pg_roles r
      WHERE rolname IN (${ROLES.map(literal).join(',')})
        AND coalesce(shobj_description(r.oid, 'pg_authid'), '') <> ${literal(MARCA)}`,
  );
}

/**
 * Crea el maestro simulado y deja que administre los roles que ya existen en el cluster (como los
 * habría creado él en RDS), sin poder usarlos (`INHERIT FALSE, SET FALSE`).
 */
function prepararCluster() {
  const previos = existentes();
  admin(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${MAESTRO}') THEN
        CREATE ROLE ${MAESTRO} LOGIN CREATEROLE CREATEDB NOSUPERUSER;
      END IF;
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${SIN_PERMISOS}') THEN
        CREATE ROLE ${SIN_PERMISOS} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
      END IF;
    END $$;
    ${previos.map((rol) => `GRANT ${rol} TO ${MAESTRO} WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;`).join('\n')}
  `);
  if (PSQL_NATIVO) {
    // Por TCP los roles del arnés necesitan contraseña: aleatoria en cada corrida.
    admin(
      Object.entries(CLAVES_DEL_ARNES)
        .map(([rol, clave]) => `ALTER ROLE ${rol} PASSWORD ${literal(clave)};`)
        .join('\n'),
    );
  }
  return previos;
}

/** Marca como "de las pruebas" los roles que el script creó, para borrarlos aunque una corrida se corte. */
function marcarCreados(previos) {
  for (const rol of ROLES) {
    if (previos.includes(rol)) continue;
    const hay = adminJson(`SELECT count(*) > 0 FROM pg_roles WHERE rolname = ${literal(rol)}`);
    if (hay) admin(`COMMENT ON ROLE ${rol} IS ${literal(MARCA)};`);
  }
}

function crearBase(base) {
  admin(`DROP DATABASE IF EXISTS ${base} WITH (FORCE);`);
  admin(`CREATE DATABASE ${base} OWNER ${MAESTRO};`);
}

/** Deja el cluster como estaba: borra las bases, los roles creados y restaura contraseñas de `.env`. */
function limpiarCluster(bases, previos) {
  for (const base of bases) admin(`DROP DATABASE IF EXISTS ${base} WITH (FORCE);`);
  const { api, scraper } = claves();
  const restaurar = { [USUARIOS.api]: api, [USUARIOS.scraper]: scraper };
  for (const rol of ROLES) {
    if (previos.includes(rol)) {
      if (restaurar[rol]) admin(`ALTER ROLE ${rol} PASSWORD ${literal(restaurar[rol])};`);
    } else {
      admin(`DROP ROLE IF EXISTS ${rol};`);
    }
  }
  admin(`DROP ROLE IF EXISTS ${SIN_PERMISOS};`);
  admin(`DROP ROLE IF EXISTS ${MAESTRO};`);
}

/** Crea un entorno aislado: una base temporal propia del maestro simulado. */
function crearEntorno(base) {
  let previos = [];

  const credenciales = (rol) => ({ user: USUARIOS[rol], password: claves()[rol] });

  /**
   * Ejecuta `db/setup-aws.sql` con `psql` como `maestro`. `omitir` lista variables que no se pasan;
   * `nombreBase: undefined` no pasa `db_name`. No se pasa `ON_ERROR_STOP` desde fuera (A5).
   */
  function ejecutarSetup({
    maestro = MAESTRO,
    omitir = [],
    contrasenas = {},
    nombreBase = base,
  } = {}) {
    const valores = { ...claves(), ...contrasenas };
    const args = [];
    for (const rol of Object.keys(VARIABLES_CONTRASENA)) {
      if (omitir.includes(VARIABLES_CONTRASENA[rol])) continue;
      args.push('-v', `${VARIABLES_CONTRASENA[rol]}=${valores[rol]}`);
    }
    if (nombreBase !== undefined) args.push('-v', `${VARIABLE_BASE}=${nombreBase}`);
    const r = psql({ usuario: maestro, entrada: fs.readFileSync(RUTA_SCRIPT, 'utf8'), args });
    marcarCreados(previos);
    return r;
  }

  function migrar() {
    return ejecutarScript('db:migrate', {
      entorno: {
        DB_NAME: base,
        DB_USER: USUARIOS.migraciones,
        DB_PASSWORD: claves().migraciones,
        DB_SSL: 'false',
      },
    });
  }

  /** Script, migraciones y script otra vez (B5): la corrida que deja una base como en producción. */
  async function prepararCompleto() {
    const primera = ejecutarSetup();
    if (primera.codigo !== 0) throw new Error(`setup-aws.sql (1.ª) falló:\n${primera.salida}`);
    const migracion = await migrar();
    if (migracion.codigo !== 0)
      throw new Error(`db:migrate falló:\n${migracion.lineas.join('\n')}`);
    const segunda = ejecutarSetup();
    if (segunda.codigo !== 0) throw new Error(`setup-aws.sql (2.ª) falló:\n${segunda.salida}`);
  }

  /** Foto de todo lo que el script puede cambiar en la base, los roles y el esquema. */
  function foto({ conContrasenas = true } = {}) {
    return adminJson(
      `SELECT json_build_object(
         'roles', (SELECT coalesce(json_agg(r ORDER BY rolname), '[]'::json) FROM (
            SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin,
                   ${conContrasenas ? 'rolpassword' : 'NULL::text AS rolpassword'}
              FROM pg_authid WHERE rolname IN (${ROLES.map(literal).join(',')})) r),
         'base', (SELECT json_build_object('dueno', pg_get_userbyid(datdba), 'acl', datacl::text)
                    FROM pg_database WHERE datname = ${literal(base)}),
         'esquema', (SELECT json_build_object('dueno', pg_get_userbyid(nspowner), 'acl', nspacl::text)
                       FROM pg_namespace WHERE nspname = 'public'),
         'tablas', (SELECT coalesce(json_agg(t ORDER BY relname), '[]'::json) FROM (
            SELECT relname, pg_get_userbyid(relowner) AS dueno, relacl::text AS acl
              FROM pg_class WHERE relnamespace = 'public'::regnamespace
               AND relkind IN ('r', 'p', 'v', 'm', 'S')) t),
         'porDefecto', (SELECT coalesce(json_agg(d ORDER BY d.rol, d.esquema, d.tipo), '[]'::json) FROM (
            SELECT pg_get_userbyid(defaclrole) AS rol, defaclnamespace::regnamespace::text AS esquema,
                   defaclobjtype AS tipo, defaclacl::text AS acl FROM pg_default_acl) d))`,
      base,
    );
  }

  /** Dueño y ACL de todas las demás bases del cluster (el script no puede tocarlas). */
  function otrasBases() {
    return adminJson(
      `SELECT coalesce(json_agg(d ORDER BY datname), '[]'::json) FROM (
         SELECT datname, pg_get_userbyid(datdba) AS dueno, datacl::text AS acl FROM pg_database
          WHERE datname <> ${literal(base)} AND datname NOT LIKE 'comparador\\_deploy02\\_%') d`,
    );
  }

  const baseExiste = (nombre) =>
    adminJson(`SELECT count(*) > 0 FROM pg_database WHERE datname = ${literal(nombre)}`);

  /** `has_table_privilege` de un usuario sobre una tabla de `public`. */
  const tiene = (rol, tabla, permiso) =>
    adminJson(
      `SELECT has_table_privilege(${literal(USUARIOS[rol])}, ${literal(`public.${tabla}`)}, ${literal(permiso)})`,
      base,
    );

  /** Cliente conectado (el que llama lo cierra) a esta base con cualquier usuario y contraseña. */
  async function conectar(user, password) {
    const { Client } = require('pg');
    const cliente = new Client({ ...configuracionDeConexion(base), user, password });
    await cliente.connect();
    return cliente;
  }

  async function conUsuario(rol, trabajo) {
    const { user, password } = credenciales(rol);
    const cliente = await conectar(user, password);
    try {
      return await trabajo(cliente);
    } finally {
      await cliente.end();
    }
  }

  async function codigoDeError(cliente, consulta) {
    try {
      await cliente.query(consulta);
      return undefined;
    } catch (error) {
      return error.code;
    }
  }

  /** `npm run db:check -- --permisos` contra esta base, como `comparador_migraciones`. */
  function verificarPermisos() {
    const c = claves();
    return ejecutarScript('db:check -- --permisos', {
      entorno: {
        DB_NAME: base,
        DB_USER: USUARIOS.migraciones,
        DB_PASSWORD: c.migraciones,
        DB_API_USER: USUARIOS.api,
        DB_API_PASSWORD: c.api,
        DB_SCRAPER_USER: USUARIOS.scraper,
        DB_SCRAPER_PASSWORD: c.scraper,
        DB_SSL: 'false',
      },
    });
  }

  return {
    base,
    antes() {
      exigirArnes();
      previos = prepararCluster();
      crearBase(base);
    },
    despues() {
      limpiarCluster([base], previos);
    },
    ejecutarSetup,
    migrar,
    prepararCompleto,
    foto,
    otrasBases,
    baseExiste,
    tiene,
    conUsuario,
    conectar,
    claves,
    codigoDeError,
    verificarPermisos,
    admin: (sql) => admin(sql, base),
    adminJson: (expresion) => adminJson(expresion, base),
    SIN_PERMISOS,
    MAESTRO,
  };
}

module.exports = { crearEntorno, RUTA_SCRIPT };
