'use strict';

/**
 * Contrato DEPLOY-01 (v4), entrega 1: A4 (cada proceso usa su usuario, decisión 3), B5 (en local,
 * sin `DB_CREDENTIALS_PARAMETER`, se usan esas variables y nunca se llama a AWS) y C4 (la salud
 * ejecuta `SELECT 1` en cada petición).
 *
 * Caja negra sin base real: cada proceso se apunta a un PostgreSQL falso que registra con qué
 * usuario y contraseña se conecta y qué consultas envía. Las cuatro parejas de variables tienen
 * valores distintos, así que se ve cuál usó cada proceso. Los endpoints de AWS se apuntan a un
 * servidor local que registra cualquier petición.
 */

const http = require('http');
const { iniciarApi, pedirSalud } = require('../../helpers/apiLocal');
const { iniciarPostgresFalso } = require('../../helpers/postgresFalso');
const { ejecutarComandoNpm, describirEjecucion } = require('../../helpers/scrapeLocal');
const { prepararEscenario } = require('../../helpers/escenarioHu01');
const { productoVtex } = require('../../fixtures/hu01/productosVtex');
const { STATUS_SALUD_OK, CUERPO_SALUD_OK } = require('../../fixtures/contrato');
const { HOST_LOCAL } = require('../../fixtures/red');
const {
  VARIABLES_API,
  VARIABLES_SCRAPER,
  VARIABLES_MIGRACIONES,
  VARIABLE_CREDENCIALES,
} = require('../../fixtures/deploy01/contratoDeploy01');

jest.setTimeout(180000);

const CREDENCIALES = Object.freeze({
  api: { usuario: 'tester_api', clave: 'clave-api-de-prueba' },
  scraper: { usuario: 'tester_scraper', clave: 'clave-scraper-de-prueba' },
  migraciones: { usuario: 'tester_migraciones', clave: 'clave-migraciones-de-prueba' },
});

// Variables que podrían dar otra conexión o credenciales por fuera de las del contrato.
const QUITAR = [
  VARIABLE_CREDENCIALES,
  'PGHOST',
  'PGPORT',
  'PGUSER',
  'PGPASSWORD',
  'PGDATABASE',
  'DATABASE_URL',
];

/** Servidor HTTP local que hace de "AWS": registra cualquier petición y responde 500. */
function iniciarAwsFalso() {
  const peticiones = [];
  const servidor = http.createServer((peticion, respuesta) => {
    peticiones.push(`${peticion.method} ${peticion.url}`);
    respuesta.writeHead(500).end();
  });
  return new Promise((resolve) => {
    servidor.listen(0, HOST_LOCAL, () =>
      resolve({
        url: `http://${HOST_LOCAL}:${servidor.address().port}`,
        peticiones,
        cerrar: () => new Promise((fin) => servidor.close(() => fin())),
      }),
    );
  });
}

function entornoFalso(postgres, aws) {
  return {
    DB_HOST: postgres.host,
    DB_PORT: String(postgres.puerto),
    DB_SSL: 'false',
    DB_NAME: 'tester_sin_base',
    DB_CONNECT_TIMEOUT_MS: '3000',
    [VARIABLES_MIGRACIONES.usuario]: CREDENCIALES.migraciones.usuario,
    [VARIABLES_MIGRACIONES.clave]: CREDENCIALES.migraciones.clave,
    [VARIABLES_API.usuario]: CREDENCIALES.api.usuario,
    [VARIABLES_API.clave]: CREDENCIALES.api.clave,
    [VARIABLES_SCRAPER.usuario]: CREDENCIALES.scraper.usuario,
    [VARIABLES_SCRAPER.clave]: CREDENCIALES.scraper.clave,
    // B5: si algo intentara llamar a AWS, llegaría aquí y no a AWS real.
    AWS_ENDPOINT_URL: aws.url,
    AWS_ENDPOINT_URL_SSM: aws.url,
    AWS_REGION: 'us-east-1',
    AWS_ACCESS_KEY_ID: 'tester',
    AWS_SECRET_ACCESS_KEY: 'tester',
  };
}

/** Usuario y contraseña de cada conexión que recibió el PostgreSQL falso. */
function credencialesRecibidas(postgres) {
  return postgres.conexiones
    .filter((conexion) => conexion.usuario !== undefined)
    .map(({ usuario, clave }) => ({ usuario, clave }));
}

function esperarCredenciales(postgres, esperadas, detalle) {
  const recibidas = credencialesRecibidas(postgres);
  expect({ hayConexiones: recibidas.length > 0, detalle }).toMatchObject({ hayConexiones: true });
  expect(recibidas).toEqual(recibidas.map(() => esperadas));
}

describe('[DEPLOY-01 A4 / B5 / C4] cada proceso se conecta con su usuario', () => {
  let postgres;
  let aws;

  afterEach(async () => {
    if (postgres) await postgres.cerrar();
    if (aws) await aws.cerrar();
    postgres = undefined;
    aws = undefined;
  });

  describe('npm run dev:api', () => {
    let api;

    afterEach(async () => {
      if (api) await api.detener();
      api = undefined;
    });

    test(`[A4] se conecta con ${VARIABLES_API.usuario}/${VARIABLES_API.clave}; [C4] ejecuta SELECT 1 en cada petición; [B5] no llama a AWS`, async () => {
      postgres = await iniciarPostgresFalso({ modo: 'aceptar' });
      aws = await iniciarAwsFalso();
      api = await iniciarApi(entornoFalso(postgres, aws));

      const respuestas = [];
      for (let numero = 0; numero < 3; numero += 1) respuestas.push(await pedirSalud());

      for (const respuesta of respuestas) {
        expect({ status: respuesta.status, cuerpo: respuesta.cuerpo }).toEqual({
          status: STATUS_SALUD_OK,
          cuerpo: CUERPO_SALUD_OK,
        });
      }
      esperarCredenciales(postgres, CREDENCIALES.api, api.salida.join('\n'));
      expect(
        postgres.consultas().filter((consulta) => /^\s*select\s+1\b/i.test(consulta)).length,
      ).toBeGreaterThanOrEqual(3);
      expect(aws.peticiones).toEqual([]);
    });
  });

  test(`[A4] npm run scrape:local se conecta con ${VARIABLES_SCRAPER.usuario}/${VARIABLES_SCRAPER.clave}; [B5] no llama a AWS`, async () => {
    postgres = await iniciarPostgresFalso({ modo: 'rechazar' });
    aws = await iniciarAwsFalso();
    const escenario = await prepararEscenario({
      comercios: [
        {
          clave: 'wong',
          catalogo: {
            leche: [
              productoVtex({ nombre: 'Leche A4', link: '/leche-a4/p', listPrice: 5, price: 4 }),
            ],
          },
        },
      ],
      busquedas: ['leche'],
    });
    try {
      const ejecucion = await escenario.ejecutar({
        entorno: entornoFalso(postgres, aws),
        quitar: QUITAR,
      });

      esperarCredenciales(postgres, CREDENCIALES.scraper, describirEjecucion(ejecucion));
      expect(aws.peticiones).toEqual([]);
    } finally {
      await escenario.cerrar();
    }
  });

  test.each(['db:check', 'db:migrate'])(
    `[A4] npm run %s sigue con ${VARIABLES_MIGRACIONES.usuario}/${VARIABLES_MIGRACIONES.clave}`,
    async (script) => {
      // El servidor falso rechaza la autenticación: nada se migra en ninguna base.
      postgres = await iniciarPostgresFalso({ modo: 'rechazar' });
      aws = await iniciarAwsFalso();

      const ejecucion = await ejecutarComandoNpm(script, {
        entorno: entornoFalso(postgres, aws),
        quitar: QUITAR,
      });

      esperarCredenciales(postgres, CREDENCIALES.migraciones, describirEjecucion(ejecucion));
    },
  );
});
