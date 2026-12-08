'use strict';

/**
 * Conexiones a la base de pruebas `comparador_test` con cada usuario de DEPLOY-01 (sección A),
 * tomando usuario y contraseña de las variables locales del contrato (decisión 3). Nunca se
 * conecta a `comparador_dev`. Cada sentencia que podría cambiar algo se ejecuta dentro de una
 * transacción que se deshace siempre (ROLLBACK).
 */

const { leerDotEnv } = require('./apiLocal');
const { BASE_DE_PRUEBAS } = require('../fixtures/hu01/contratoHu01');

function entorno() {
  return { ...leerDotEnv(), ...process.env };
}

/** Variables que faltan o están vacías. */
function variablesFaltantes(nombres) {
  const env = entorno();
  return nombres.filter((nombre) => !env[nombre] || !String(env[nombre]).trim());
}

/**
 * Abre un cliente a `comparador_test` con el usuario y la contraseña de esas variables.
 * @param {{usuario: string, clave: string}} variables nombres de las variables
 */
async function conectarComo(variables) {
  const { Client } = require('pg');
  const env = entorno();
  const cliente = new Client({
    host: env.DB_HOST,
    port: Number(env.DB_PORT),
    // Siempre la base de pruebas (decisión 29 de HU-01): nunca comparador_dev.
    database: BASE_DE_PRUEBAS,
    user: env[variables.usuario],
    password: env[variables.clave],
    ssl: String(env.DB_SSL).toLowerCase() === 'true' ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: Number(env.DB_CONNECT_TIMEOUT_MS || 5000),
  });
  await cliente.connect();
  const { rows } = await cliente.query('SELECT current_database() AS base');
  if (rows[0].base !== BASE_DE_PRUEBAS) {
    await cliente.end();
    throw new Error(`La conexión apunta a ${rows[0].base}, no a ${BASE_DE_PRUEBAS}`);
  }
  return cliente;
}

/**
 * Ejecuta `pasos(cliente)` dentro de BEGIN … ROLLBACK. Devuelve `{ ok: true, valor }` o
 * `{ ok: false, codigo, mensaje }` con el código SQL del primer error.
 */
async function enTransaccionDeshecha(cliente, pasos) {
  await cliente.query('BEGIN');
  try {
    const valor = await pasos(cliente);
    return { ok: true, valor };
  } catch (error) {
    return { ok: false, codigo: error.code, mensaje: error.message };
  } finally {
    await cliente.query('ROLLBACK');
  }
}

/** Una sola sentencia, dentro de una transacción deshecha. */
function intentar(cliente, sql, parametros = []) {
  return enTransaccionDeshecha(cliente, async (c) => {
    const { rowCount, rows } = await c.query(sql, parametros);
    return { rowCount, rows };
  });
}

module.exports = { entorno, variablesFaltantes, conectarComo, enTransaccionDeshecha, intentar };
