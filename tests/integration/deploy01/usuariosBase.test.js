'use strict';

/**
 * Contrato DEPLOY-01 v3, sección A: usuarios de base de datos separados (SEC-01, ADR-0003), en
 * `comparador_test`. A5 (todo lo anterior sigue en verde) es la corrida completa de las pruebas
 * del veredicto; A6 (idempotencia de `setup-local.sql`) lo ejecuta solo el humano con `postgres`:
 * ver `informes/TESTER-DEPLOY-01-E1.md`. B5 (local no llama a AWS) se comprueba en A4.
 */

const {
  VARIABLES_USUARIOS,
  CODIGO_SIN_PERMISO,
  VARIABLE_CREDENCIALES_AWS,
} = require('../../fixtures/deploy01/contratoDeploy01');
const { BASE_DE_PRUEBAS, COMERCIOS } = require('../../fixtures/hu01/contratoHu01');
const { puertoCerrado } = require('../../fixtures/red');
const {
  credenciales,
  entornoDeCredenciales,
  conUsuario,
  exigirUsuariosDeploy01,
  codigoDeError,
} = require('../../helpers/baseDeploy01');
const { publicacionesDe } = require('../../helpers/baseHu01');
const { iniciarApi, pedirSalud } = require('../../helpers/apiLocal');
const { ejecutarScript, describirEjecucion } = require('../../helpers/scrapeLocal');
const {
  prod,
  catalogoDe,
  exigirBaseHu02,
  contextoDeSuite,
} = require('../../helpers/escenarioHu02');
const { partirDeBaseLimpiaHu02 } = require('../../helpers/baseHu02');

jest.setTimeout(180000);

const SLUG_PRUEBA = 'deploy01-prueba';

describe('[DEPLOY-01 A] usuarios de base de datos separados', () => {
  beforeAll(exigirUsuariosDeploy01);

  describe('[A1] comparador_api solo lee', () => {
    test.each(['comercio', 'publicacion'])('SELECT funciona en %s', async (tabla) => {
      const filas = await conUsuario(credenciales().api, (cliente) =>
        cliente.query(`SELECT count(*)::int AS total FROM ${tabla}`),
      );

      expect(filas.rows[0].total).toBeGreaterThanOrEqual(0);
    });

    test.each([
      [
        'INSERT',
        "INSERT INTO publicacion (comercio_id, nombre_original, url, precio_regular, fecha_captura) VALUES (1, 'x', 'x', 1, now())",
      ],
      ['UPDATE', 'UPDATE publicacion SET precio_regular = 1 WHERE false'],
      ['DELETE', 'DELETE FROM publicacion WHERE false'],
      ['INSERT en comercio', "INSERT INTO comercio (slug, nombre, activo) VALUES ('x', 'x', true)"],
      ['UPDATE en comercio', 'UPDATE comercio SET nombre = nombre WHERE false'],
      ['DELETE en comercio', 'DELETE FROM comercio WHERE false'],
    ])('%s falla por permisos (42501)', async (_operacion, sentencia) => {
      const codigo = await conUsuario(credenciales().api, (cliente) =>
        codigoDeError(cliente, sentencia),
      );

      expect(codigo).toBe(CODIGO_SIN_PERMISO);
    });
  });

  describe('[A2] comparador_scraper escribe precios pero no borra', () => {
    test('SELECT, INSERT y UPDATE en comercio y publicacion funcionan (en una transacción que se deshace)', async () => {
      await conUsuario(credenciales().scraper, async (cliente) => {
        await cliente.query('BEGIN');
        try {
          await cliente.query('SELECT count(*) FROM comercio');
          await cliente.query('SELECT count(*) FROM publicacion');
          const { rows } = await cliente.query(
            'INSERT INTO comercio (slug, nombre, activo) VALUES ($1, $2, true) RETURNING id',
            [SLUG_PRUEBA, 'Prueba DEPLOY-01'],
          );
          const comercioId = rows[0].id;
          await cliente.query('UPDATE comercio SET nombre = $2 WHERE id = $1', [
            comercioId,
            'Otro nombre',
          ]);
          const { rows: publicacion } = await cliente.query(
            `INSERT INTO publicacion
               (comercio_id, nombre_original, marca, categoria_origen, url, precio_regular,
                precio_oferta, fecha_captura)
             VALUES ($1, 'Producto de prueba', 'Marca', '/Categoria/', 'https://prueba.test/p', 5.90, 4.90, now())
             RETURNING id`,
            [comercioId],
          );
          const actualizadas = await cliente.query(
            'UPDATE publicacion SET precio_regular = 6.50 WHERE id = $1',
            [publicacion[0].id],
          );
          expect(actualizadas.rowCount).toBe(1);
        } finally {
          await cliente.query('ROLLBACK');
        }
      });
    });

    test('DELETE en publicacion falla por permisos (42501): HU-01 decisión 6, no se borra', async () => {
      const codigo = await conUsuario(credenciales().scraper, (cliente) =>
        codigoDeError(cliente, 'DELETE FROM publicacion WHERE false'),
      );

      expect(codigo).toBe(CODIGO_SIN_PERMISO);
    });
  });

  describe('[A3] nadie más cambia el esquema', () => {
    test.each(['api', 'scraper'])('como comparador_%s: CREATE TABLE falla (42501)', async (rol) => {
      const tabla = `deploy01_prueba_${rol}`;
      await conUsuario(credenciales()[rol], async (cliente) => {
        try {
          const codigo = await codigoDeError(cliente, `CREATE TABLE ${tabla} (id int)`);
          expect(codigo).toBe(CODIGO_SIN_PERMISO);
        } finally {
          // Si el CREATE hubiera funcionado, no deja la tabla.
          await codigoDeError(cliente, `DROP TABLE IF EXISTS ${tabla}`);
        }
      });
    });
  });

  describe('[A4] cada proceso usa su usuario', () => {
    const ctx = contextoDeSuite();
    const WONG = COMERCIOS.wong.slug;

    beforeAll(exigirBaseHu02);
    beforeEach(partirDeBaseLimpiaHu02);
    afterEach(ctx.cerrarTodo);

    /** Credenciales del dueño con contraseña inválida, para que el proceso no pueda usarlas. */
    const duenoInvalido = { DB_USER: 'usuario_inexistente', DB_PASSWORD: 'contrasena-invalida' };

    async function escenarioDeUnProducto() {
      return ctx.preparar({
        comercios: [{ clave: 'wong', catalogo: catalogoDe(prod('Arroz Costeño 1 kg', 'Costeño')) }],
      });
    }

    test('[A4, B5] npm run scrape:local con DB_SCRAPER_* válidas, sin DB_USER válido, sin DB_CREDENTIALS_PARAMETER y sin AWS → guarda', async () => {
      const escenario = await escenarioDeUnProducto();
      const ejecucion = await escenario.ejecutar({
        entorno: {
          ...entornoDeCredenciales(),
          ...duenoInvalido,
          // Si el proceso llamara a AWS (B5), fallaría: el endpoint no responde.
          AWS_ENDPOINT_URL: `http://127.0.0.1:${await puertoCerrado()}`,
          AWS_REGION: 'us-east-1',
          AWS_ACCESS_KEY_ID: 'sin-acceso',
          AWS_SECRET_ACCESS_KEY: 'sin-acceso',
        },
        quitar: [VARIABLE_CREDENCIALES_AWS],
      });

      expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).toMatchObject({
        codigo: 0,
      });
      expect(await publicacionesDe(WONG)).toHaveLength(1);
    });

    test('npm run scrape:local con una contraseña de DB_SCRAPER_PASSWORD inválida (y DB_USER válido) → no guarda nada', async () => {
      const escenario = await escenarioDeUnProducto();

      await escenario.ejecutar({
        entorno: {
          ...entornoDeCredenciales(),
          [VARIABLES_USUARIOS.scraperPassword]: 'contrasena-invalida',
        },
        quitar: [VARIABLE_CREDENCIALES_AWS],
      });

      expect(await publicacionesDe(WONG)).toEqual([]);
    });

    describe('npm run dev:api', () => {
      let api;
      afterEach(async () => {
        if (api) await api.detener();
        api = undefined;
      });

      test('con DB_API_* válidas y DB_USER inválido → la salud responde 200', async () => {
        api = await iniciarApi({
          ...entornoDeCredenciales(),
          ...duenoInvalido,
          DB_NAME: BASE_DE_PRUEBAS,
        });

        const respuesta = await pedirSalud();

        expect(respuesta.status).toBe(200);
      });

      test('con DB_API_PASSWORD inválida (y DB_USER válido) → la salud responde 503', async () => {
        const { dueno } = credenciales();
        api = await iniciarApi({
          ...entornoDeCredenciales(),
          [VARIABLES_USUARIOS.apiPassword]: 'contrasena-invalida',
          DB_USER: dueno.user,
          DB_PASSWORD: dueno.password,
          DB_NAME: BASE_DE_PRUEBAS,
        });

        const respuesta = await pedirSalud();

        expect(respuesta.status).toBe(503);
      });
    });

    describe('npm run db:check', () => {
      const entornoDeDueno = () => {
        const { dueno } = credenciales();
        return { DB_USER: dueno.user, DB_PASSWORD: dueno.password, DB_NAME: BASE_DE_PRUEBAS };
      };

      test('usa DB_USER/DB_PASSWORD: funciona aunque las contraseñas de API y scraper sean inválidas', async () => {
        const ejecucion = await ejecutarScript('db:check', {
          entorno: {
            ...entornoDeDueno(),
            [VARIABLES_USUARIOS.apiPassword]: 'contrasena-invalida',
            [VARIABLES_USUARIOS.scraperPassword]: 'contrasena-invalida',
          },
        });

        expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).toMatchObject({
          codigo: 0,
        });
      });

      test('con DB_PASSWORD inválida falla aunque las credenciales de API y scraper sean válidas', async () => {
        const ejecucion = await ejecutarScript('db:check', {
          entorno: {
            ...entornoDeCredenciales(),
            ...entornoDeDueno(),
            DB_PASSWORD: 'contrasena-invalida',
          },
        });

        expect(ejecucion.codigo).not.toBe(0);
      });
    });
  });
});
