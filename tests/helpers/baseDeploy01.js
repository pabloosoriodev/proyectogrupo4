'use strict';

/**
 * Conexión a `comparador_test` con cada usuario de DEPLOY-01 (sección A). No crea usuarios, tablas
 * ni bases: los usuarios los crea el LEAD con `db/setup-local.sql` (decisión 13).
 */

const { leerDotEnv } = require('./apiLocal');
const { configuracionBase } = require('./baseHu01');
const { VARIABLES_USUARIOS } = require('../fixtures/deploy01/contratoDeploy01');
const { BASE_DE_PRUEBAS } = require('../fixtures/hu01/contratoHu01');

/** Credenciales de los tres usuarios, tomadas de `.env` y del entorno del proceso. */
function credenciales() {
  const env = { ...leerDotEnv(), ...process.env };
  return {
    dueno: { user: env.DB_USER, password: env.DB_PASSWORD },
    api: {
      user: env[VARIABLES_USUARIOS.apiUser],
      password: env[VARIABLES_USUARIOS.apiPassword],
    },
    scraper: {
      user: env[VARIABLES_USUARIOS.scraperUser],
      password: env[VARIABLES_USUARIOS.scraperPassword],
    },
  };
}

/** Variables de entorno `DB_API_*` y `DB_SCRAPER_*` con las credenciales reales (para los hijos). */
function entornoDeCredenciales() {
  const { api, scraper } = credenciales();
  return {
    [VARIABLES_USUARIOS.apiUser]: api.user,
    [VARIABLES_USUARIOS.apiPassword]: api.password,
    [VARIABLES_USUARIOS.scraperUser]: scraper.user,
    [VARIABLES_USUARIOS.scraperPassword]: scraper.password,
  };
}

/** Ejecuta `trabajo(cliente)` conectado como `usuario` (`{user, password}`) a `comparador_test`. */
async function conUsuario(usuario, trabajo) {
  const { Client } = require('pg');
  const cliente = new Client({
    ...configuracionBase(),
    database: BASE_DE_PRUEBAS,
    user: usuario.user,
    password: usuario.password,
  });
  await cliente.connect();
  try {
    return await trabajo(cliente);
  } finally {
    await cliente.end();
  }
}

/**
 * Corta la suite con un mensaje claro si faltan las variables o los usuarios no existen en la base
 * de pruebas: esas pruebas quedan NO EJECUTADAS (encargo, punto 5).
 */
async function exigirUsuariosDeploy01() {
  const { api, scraper } = credenciales();
  const valores = {
    [VARIABLES_USUARIOS.apiUser]: api.user,
    [VARIABLES_USUARIOS.apiPassword]: api.password,
    [VARIABLES_USUARIOS.scraperUser]: scraper.user,
    [VARIABLES_USUARIOS.scraperPassword]: scraper.password,
  };
  const faltan = Object.keys(valores).filter((nombre) => !valores[nombre]);
  if (faltan.length) {
    throw new Error(
      `NO EJECUTADA: faltan las variables ${faltan.join(', ')} en el .env o en el entorno ` +
        '(las completa el humano tras ejecutar setup-local.sql, decisión 13).',
    );
  }
  for (const [nombre, usuario] of Object.entries({ api, scraper })) {
    try {
      await conUsuario(usuario, (cliente) => cliente.query('SELECT 1'));
    } catch (error) {
      throw new Error(
        `NO EJECUTADA: no se pudo conectar como ${usuario.user} (${nombre}) a ${BASE_DE_PRUEBAS}: ` +
          `${error.message || error.code || 'sin conexión'}. Lo crea el LEAD con setup-local.sql.`,
      );
    }
  }
}

/** Código SQLSTATE del error que lanza `consulta` (`undefined` si no falla). */
async function codigoDeError(cliente, consulta, valores = []) {
  try {
    await cliente.query(consulta, valores);
    return undefined;
  } catch (error) {
    return error.code;
  }
}

module.exports = {
  credenciales,
  entornoDeCredenciales,
  conUsuario,
  exigirUsuariosDeploy01,
  codigoDeError,
};
