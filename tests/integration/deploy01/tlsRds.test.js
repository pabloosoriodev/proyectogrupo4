'use strict';

/**
 * Contrato DEPLOY-01 v3.3, sección I: conexión TLS a RDS con verificación del certificado
 * (decisiones 20 y 21). Casos I2–I7, de caja negra, por los comandos públicos de cada cliente:
 * `npm run dev:api` (API), `npm run scrape:local` (orquestador + scraper, HU-01 A), `npm run db:migrate`
 * y `npm run db:check`.
 *
 * Contra quién se conectan:
 * - I2–I5 y la parte "sin SSLRequest" de I6: un servidor PostgreSQL FALSO con TLS del TESTER
 *   (`helpers/postgresTlsFalso.js`), con CA y certificados de prueba de `tests/fixtures/deploy01/tls`.
 *   No es una base: solo responde `SELECT 1`, así que ningún comando migra ni escribe nada.
 * - I6 con base real: `comparador_test` (PostgreSQL local sin SSL), solo `GET /v1/health` y
 *   `db:check`. Nunca `comparador_dev`.
 *
 * Nunca se llama a AWS: `DB_CREDENTIALS_PARAMETER` se quita y `AWS_ENDPOINT_URL` apunta a un puerto
 * cerrado (B5).
 *
 * Cómo se observa "el certificado se rechazó": el cliente abre con `SSLRequest`, el servidor negocia
 * TLS y el cliente cierra sin mandar el `StartupMessage` ni consultas. La única diferencia con I5,
 * donde el mismo comando sí se conecta, es la CA configurada.
 */

const {
  VARIABLE_SSL,
  VARIABLE_CA_SSL,
  VARIABLE_CREDENCIALES_AWS,
  CLIENTES_TLS,
} = require('../../fixtures/deploy01/contratoDeploy01');
const { RUTAS, servidor } = require('../../fixtures/deploy01/certificadosPrueba');
const { puertoCerrado } = require('../../fixtures/red');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const { BASE_DE_PRUEBAS } = require('../../fixtures/hu01/contratoHu01');
const { iniciarPostgresTlsFalso } = require('../../helpers/postgresTlsFalso');
const { iniciarApi, pedirSalud } = require('../../helpers/apiLocal');
const { ejecutarScript, describirEjecucion } = require('../../helpers/scrapeLocal');
const { prepararEscenarioHu02, prod, catalogoDe } = require('../../helpers/escenarioHu02');
const {
  credenciales,
  entornoDeCredenciales,
  exigirUsuariosDeploy01,
} = require('../../helpers/baseDeploy01');
const path = require('path');

jest.setTimeout(240000);

const SIN_DOTENV = path.join(RAIZ_REPO, 'tests', 'fixtures', 'sinDotenv.js').replace(/\\/g, '/');

/** Usuario ficticio por variable: así se ve qué pareja de variables usó cada proceso (A4). */
const USUARIOS_FICTICIOS = Object.freeze({
  DB_USER: 'tester_migraciones',
  DB_API_USER: 'tester_api',
  DB_SCRAPER_USER: 'tester_scraper',
});

/**
 * Variables que podrían desviar la conexión o desactivar la verificación desde fuera del código:
 * se quitan siempre, para que el resultado dependa solo de DB_SSL y DB_SSL_CA_PATH.
 */
const QUITAR_SIEMPRE = Object.freeze([
  VARIABLE_CREDENCIALES_AWS,
  'DATABASE_URL',
  'PGHOST',
  'PGPORT',
  'PGUSER',
  'PGPASSWORD',
  'PGDATABASE',
  'PGSSLMODE',
  'PGSSLROOTCERT',
  'NODE_TLS_REJECT_UNAUTHORIZED',
  'NODE_EXTRA_CA_CERTS',
]);

/** Texto de un error de certificado de Node/OpenSSL (en inglés) o en castellano. */
const ERROR_DE_CERTIFICADO =
  /certificate|certificado|CERT_|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER|SELF_SIGNED/i;

async function entornoContraFalso(falso, { dbSsl, rutaCa }) {
  const entorno = {
    DB_HOST: falso.host,
    DB_PORT: String(falso.puerto),
    DB_NAME: 'tester_sin_base',
    DB_PASSWORD: 'tester',
    DB_API_PASSWORD: 'tester',
    DB_SCRAPER_PASSWORD: 'tester',
    ...USUARIOS_FICTICIOS,
    DB_CONNECT_TIMEOUT_MS: '3000',
    [VARIABLE_SSL]: dbSsl,
    // B5: si algún proceso llamara a AWS, fallaría contra un puerto cerrado.
    AWS_ENDPOINT_URL: `http://127.0.0.1:${await puertoCerrado()}`,
    AWS_REGION: 'us-east-1',
    AWS_ACCESS_KEY_ID: 'sin-acceso',
    AWS_SECRET_ACCESS_KEY: 'sin-acceso',
  };
  const quitar = [...QUITAR_SIEMPRE];
  if (rutaCa) entorno[VARIABLE_CA_SSL] = rutaCa;
  else quitar.push(VARIABLE_CA_SSL);
  return { entorno, quitar };
}

/**
 * Ejecuta el cliente con su comando público contra el servidor falso.
 * @returns {Promise<{salida: string[], codigo?: number, saludStatus?: number}>}
 */
async function ejecutarCliente(clave, falso, opciones) {
  const { entorno, quitar } = await entornoContraFalso(falso, opciones);

  if (clave === 'api') {
    const api = await iniciarApi(
      {
        ...entorno,
        NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require "${SIN_DOTENV}"`]
          .filter(Boolean)
          .join(' '),
      },
      { quitar },
    );
    try {
      const respuesta = await pedirSalud().catch((error) => ({ status: -1, error }));
      await falso.esperarCierre(5000);
      return { salida: api.salida, saludStatus: respuesta.status };
    } finally {
      await api.detener();
    }
  }

  if (clave === 'scraper') {
    const escenario = await prepararEscenarioHu02({
      comercios: [{ clave: 'wong', catalogo: catalogoDe(prod('Arroz Costeño 1 kg', 'Costeño')) }],
    });
    try {
      const ejecucion = await escenario.ejecutar({ entorno, quitar });
      return {
        ...ejecucion,
        salida: [...ejecucion.lineas, ...escenario.dlq().map((e) => JSON.stringify(e))],
      };
    } finally {
      await escenario.cerrar();
    }
  }

  const ejecucion = await ejecutarScript(CLIENTES_TLS[clave].comando, { entorno, quitar });
  return { ...ejecucion, salida: ejecucion.lineas };
}

function resumen(falso, resultado) {
  return JSON.stringify(
    {
      conexiones: falso.conexiones,
      codigo: resultado.codigo,
      saludStatus: resultado.saludStatus,
      salida: resultado.salida.slice(-40),
    },
    null,
    2,
  );
}

const CLIENTES = Object.entries(CLIENTES_TLS).map(([clave, { comando, variableUsuario }]) => [
  comando,
  clave,
  USUARIOS_FICTICIOS[variableUsuario],
]);

describe.each(CLIENTES)('[I7] npm run %s', (comando, clave, usuarioEsperado) => {
  let falso;
  afterEach(async () => {
    if (falso) await falso.cerrar();
    falso = undefined;
  });

  /** Ninguna conexión pasó del TLS: sin StartupMessage ni consultas, pero sí hubo SSLRequest. */
  function esperarRechazoDelCertificado(resultado) {
    const detalle = resumen(falso, resultado);
    expect({ huboConexion: falso.conexiones.length > 0, detalle }).toEqual({
      huboConexion: true,
      detalle,
    });
    expect({ primerMensaje: falso.conexiones.map((c) => c.primerMensaje), detalle }).toEqual({
      primerMensaje: falso.conexiones.map(() => 'SSLRequest'),
      detalle,
    });
    expect({ inicios: falso.conexiones.filter((c) => c.inicio).length, detalle }).toEqual({
      inicios: 0,
      detalle,
    });
    expect({ consultas: falso.conexiones.flatMap((c) => c.consultas), detalle }).toEqual({
      consultas: [],
      detalle,
    });
    if (clave === 'api') expect(resultado.saludStatus).not.toBe(200);
    if (clave === 'migraciones' || clave === 'chequeo') expect(resultado.codigo).not.toBe(0);
  }

  test(`[I2] ${VARIABLE_SSL}=true y sin ${VARIABLE_CA_SSL}: la verificación sigue activa (un certificado de una CA que no es de RDS se rechaza)`, async () => {
    falso = await iniciarPostgresTlsFalso(servidor('servidorA'));

    const resultado = await ejecutarCliente(clave, falso, { dbSsl: 'true' });

    esperarRechazoDelCertificado(resultado);
  });

  test(`[I3, I4] ${VARIABLE_SSL}=true y ${VARIABLE_CA_SSL} = CA A, servidor firmado por la CA B: falla con un error de certificado y no envía ninguna consulta`, async () => {
    falso = await iniciarPostgresTlsFalso(servidor('servidorB'));

    const resultado = await ejecutarCliente(clave, falso, {
      dbSsl: 'true',
      rutaCa: RUTAS.caA,
    });

    esperarRechazoDelCertificado(resultado);
    // Solo la salida del programa (y su DLQ, en el scraper), no lo que registró el servidor falso.
    expect({ salidaDelPrograma: resultado.salida.join('\n') }).toEqual({
      salidaDelPrograma: expect.stringMatching(ERROR_DE_CERTIFICADO),
    });
  });

  test(`[I3, I5] ${VARIABLE_SSL}=true y ${VARIABLE_CA_SSL} = CA A, servidor firmado por la CA A: se conecta por TLS con su usuario${
    clave === 'api' ? ' y SELECT 1 responde (salud 200)' : ''
  }`, async () => {
    falso = await iniciarPostgresTlsFalso(servidor('servidorA'));

    const resultado = await ejecutarCliente(clave, falso, {
      dbSsl: 'true',
      rutaCa: RUTAS.caA,
    });

    const detalle = resumen(falso, resultado);
    const porTls = falso.conexiones.filter((c) => c.inicioPorTls);
    expect({ huboConexionPorTls: porTls.length > 0, detalle }).toEqual({
      huboConexionPorTls: true,
      detalle,
    });
    expect({
      sinTls: falso.conexiones.filter((c) => c.inicio && !c.inicioPorTls),
      detalle,
    }).toEqual({ sinTls: [], detalle });
    expect(porTls.map((c) => c.inicio.usuario)).toEqual(porTls.map(() => usuarioEsperado));
    if (clave === 'api') {
      expect({ saludStatus: resultado.saludStatus, detalle }).toEqual({
        saludStatus: 200,
        detalle,
      });
      expect(porTls.flatMap((c) => c.consultas)).toContain('SELECT 1');
    }
  });

  test(`[I6] ${VARIABLE_SSL}=false: la conexión va sin SSL (primer mensaje StartupMessage)`, async () => {
    falso = await iniciarPostgresTlsFalso(servidor('servidorA'));

    const resultado = await ejecutarCliente(clave, falso, { dbSsl: 'false' });

    const detalle = resumen(falso, resultado);
    expect({ huboConexion: falso.conexiones.length > 0, detalle }).toEqual({
      huboConexion: true,
      detalle,
    });
    expect({ primerMensaje: falso.conexiones.map((c) => c.primerMensaje), detalle }).toEqual({
      primerMensaje: falso.conexiones.map(() => 'StartupMessage'),
      detalle,
    });
    expect(falso.conexiones.filter((c) => c.inicio).map((c) => c.inicio.usuario)).toEqual(
      falso.conexiones.filter((c) => c.inicio).map(() => usuarioEsperado),
    );
    expect(falso.conexiones.some((c) => c.inicio)).toBe(true);
  });
});

describe(`[I6] ${VARIABLE_SSL}=false contra ${BASE_DE_PRUEBAS} (PostgreSQL local sin SSL), como hoy`, () => {
  beforeAll(exigirUsuariosDeploy01);

  const entornoReal = () => {
    const { dueno } = credenciales();
    return {
      ...entornoDeCredenciales(),
      DB_USER: dueno.user,
      DB_PASSWORD: dueno.password,
      DB_NAME: BASE_DE_PRUEBAS, // nunca comparador_dev
      [VARIABLE_SSL]: 'false',
    };
  };

  test('npm run dev:api: GET /v1/health responde 200', async () => {
    const api = await iniciarApi(
      {
        ...entornoReal(),
        NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require "${SIN_DOTENV}"`]
          .filter(Boolean)
          .join(' '),
      },
      { quitar: [...QUITAR_SIEMPRE, VARIABLE_CA_SSL] },
    );
    try {
      const respuesta = await pedirSalud();
      expect({ status: respuesta.status, salida: api.salida.slice(-20) }).toMatchObject({
        status: 200,
      });
    } finally {
      await api.detener();
    }
  });

  test('npm run db:check: código 0', async () => {
    const ejecucion = await ejecutarScript(CLIENTES_TLS.chequeo.comando, {
      entorno: entornoReal(),
      quitar: [...QUITAR_SIEMPRE, VARIABLE_CA_SSL],
    });
    expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).toMatchObject({
      codigo: 0,
    });
  });
});
