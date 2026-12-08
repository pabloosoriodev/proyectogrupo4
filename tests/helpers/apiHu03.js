'use strict';

/**
 * Arranca la API local (`npm run dev:api`) para las pruebas de HU-03 con su propia configuración:
 * base de pruebas, usuario de solo lectura (`DB_API_*`), `UMBRAL_BUSQUEDA` y
 * `RESULTADOS_POR_PAGINA`. El proceso no lee el `.env` (aislamiento): solo recibe lo que se le
 * entrega, más las `DB_*` de conexión del `.env`.
 */

const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { RAIZ_REPO, urlBaseApi } = require('../fixtures/contrato');
const { BASE_DE_PRUEBAS } = require('../fixtures/hu01/contratoHu01');
const { VARIABLES, UMBRAL_INICIAL, POR_PAGINA_INICIAL } = require('../fixtures/hu03/contratoHu03');
const { ORIGEN_CORS_DE_PRUEBA } = require('../fixtures/contrato');
const { iniciarApi, leerDotEnv, registrosJson } = require('./apiLocal');
const { entornoDeCredenciales } = require('./baseDeploy01');

const ES_WINDOWS = process.platform === 'win32';
const SIN_DOTENV = path.join(RAIZ_REPO, 'tests', 'fixtures', 'sinDotenv.js').replace(/\\/g, '/');

/** Entorno de una API de HU-03 sana (la prueba lo cambia con `entorno` y `quitar`). */
function entornoBase({
  umbral = UMBRAL_INICIAL,
  porPagina = POR_PAGINA_INICIAL,
  horas = '24',
} = {}) {
  const env = { ...leerDotEnv(), ...process.env };
  return {
    // Solo la conexión del `.env`; usuario, base y umbrales los fija la prueba.
    DB_HOST: env.DB_HOST,
    DB_PORT: env.DB_PORT,
    DB_SSL: env.DB_SSL,
    DB_CONNECT_TIMEOUT_MS: env.DB_CONNECT_TIMEOUT_MS || '5000',
    DB_NAME: BASE_DE_PRUEBAS,
    ...entornoDeCredenciales(),
    CORS_ALLOWED_ORIGIN: ORIGEN_CORS_DE_PRUEBA,
    [VARIABLES.umbral]: String(umbral),
    [VARIABLES.porPagina]: String(porPagina),
    HORAS_PRECIO_VIGENTE: String(horas),
    NODE_OPTIONS: `--require "${SIN_DOTENV}"`,
  };
}

/**
 * Inicia la API sana. Devuelve `{ salida, detener, pedir }`; `pedir(ruta)` hace un GET.
 * @param {{umbral?: string|number, porPagina?: string|number, entorno?: Record<string,string>,
 *   quitar?: string[]}} opciones
 */
async function iniciarApiHu03({ umbral, porPagina, horas, entorno = {}, quitar = [] } = {}) {
  const api = await iniciarApi(
    { ...entornoBase({ umbral, porPagina, horas }), ...entorno },
    { quitar },
  );
  return { ...api, pedir: pedir };
}

/**
 * GET a la API local sin autenticación. Devuelve `{ status, cuerpo, texto, cabeceras, duracionMs }`.
 * @param {string} rutaYConsulta por ejemplo `/v1/productos?q=leche`
 * @param {{origen?: string, metodo?: string, timeoutMs?: number}} [opciones]
 */
async function pedir(rutaYConsulta, { origen, metodo = 'GET', timeoutMs = 15000 } = {}) {
  const inicio = Date.now();
  const respuesta = await fetch(new URL(rutaYConsulta, urlBaseApi()), {
    method: metodo,
    headers: origen ? { Origin: origen } : {},
    signal: AbortSignal.timeout(timeoutMs),
  });
  const texto = await respuesta.text();
  let cuerpo;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    cuerpo = undefined;
  }
  return {
    status: respuesta.status,
    cuerpo,
    texto,
    cabeceras: respuesta.headers,
    duracionMs: Date.now() - inicio,
  };
}

/**
 * Intenta arrancar la API y espera `esperaMs` a que termine. Sirve para H3: si la configuración es
 * inválida el proceso debe terminar con un log `error`. Si sigue vivo, la mata.
 * @returns {Promise<{termino: boolean, codigo: number|null, logs: object[], lineas: string[]}>}
 */
function arrancarYEsperarSalida({ entorno = {}, quitar = [], esperaMs = 20000 } = {}) {
  const env = {
    ...process.env,
    ...entornoBase(),
    API_PORT: new URL(urlBaseApi()).port,
    ...entorno,
  };
  for (const clave of quitar) delete env[clave];
  const lineas = [];
  let resto = '';
  const proceso = spawn(
    ES_WINDOWS ? 'npm run dev:api' : 'npm',
    ES_WINDOWS ? [] : ['run', 'dev:api'],
    {
      cwd: RAIZ_REPO,
      env,
      shell: ES_WINDOWS,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const alRecibir = (trozo) => {
    const partes = (resto + trozo.toString('utf8')).split(/\r?\n/);
    resto = partes.pop();
    lineas.push(...partes);
  };
  proceso.stdout.on('data', alRecibir);
  proceso.stderr.on('data', alRecibir);

  return new Promise((resolve) => {
    let termino = false;
    const matar = () => {
      if (ES_WINDOWS)
        spawnSync('taskkill', ['/pid', String(proceso.pid), '/T', '/F'], { stdio: 'ignore' });
      else proceso.kill('SIGKILL');
    };
    const limite = setTimeout(() => {
      matar();
      resolve({ termino, codigo: null, logs: registrosJson(lineas), lineas });
    }, esperaMs);
    proceso.once('close', (codigo) => {
      termino = true;
      clearTimeout(limite);
      if (resto) lineas.push(resto);
      resolve({ termino, codigo, logs: registrosJson(lineas), lineas });
    });
  });
}

module.exports = { entornoBase, iniciarApiHu03, pedir, arrancarYEsperarSalida };
