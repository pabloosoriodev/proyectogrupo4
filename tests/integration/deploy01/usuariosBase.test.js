'use strict';

/**
 * Contrato DEPLOY-01 (v4), entrega 1, sección A: usuarios de base separados (SEC-01, ADR-0003).
 *
 * Given: `comparador_test` con la migración de HU-01 y `db/setup-local.sql` ejecutado por el
 *        humano como `postgres` (decisión 13), y `.env` con DB_API_* y DB_SCRAPER_*.
 * When:  conectado como `comparador_api` o `comparador_scraper`, se ejecuta cada sentencia.
 * Then:  lo permitido funciona y lo prohibido falla con 42501.
 *
 * Todo pasa dentro de transacciones que se deshacen (ROLLBACK): no queda ningún cambio, y nunca se
 * toca `comparador_dev`. A6 (ejecutar `setup-local.sql` dos veces) lo verifica el humano por comando.
 */

const fs = require('fs');
const {
  ARCHIVOS,
  USUARIO_DUENO,
  USUARIO_API,
  USUARIO_SCRAPER,
  CODIGO_SIN_PERMISO,
  VARIABLES_API,
  VARIABLES_SCRAPER,
} = require('../../fixtures/deploy01/contratoDeploy01');
const {
  TABLA_COMERCIO,
  TABLA_PUBLICACION,
  BASE_DE_PRUEBAS,
} = require('../../fixtures/hu01/contratoHu01');
const { exigirTablasHu01 } = require('../../helpers/pruebaHu01');
const {
  entorno,
  variablesFaltantes,
  conectarComo,
  enTransaccionDeshecha,
  intentar,
} = require('../../helpers/usuariosBase');

jest.setTimeout(60000);

const VARIABLES_NECESARIAS = [
  VARIABLES_API.usuario,
  VARIABLES_API.clave,
  VARIABLES_SCRAPER.usuario,
  VARIABLES_SCRAPER.clave,
];

const SLUG_DE_PRUEBA = 'tester-deploy01';

async function insertarComercio(cliente) {
  const { rows } = await cliente.query(
    `INSERT INTO ${TABLA_COMERCIO} (slug, nombre, activo) VALUES ($1, $2, false) RETURNING id`,
    [`${SLUG_DE_PRUEBA}-${Date.now()}`, 'Comercio de prueba DEPLOY-01'],
  );
  return rows[0].id;
}

async function insertarPublicacion(cliente, comercioId) {
  const { rows } = await cliente.query(
    `INSERT INTO ${TABLA_PUBLICACION}
       (comercio_id, grupo_id, nombre_original, marca, categoria_origen, url, precio_regular,
        precio_oferta, fecha_captura)
     VALUES ($1, NULL, 'Leche DEPLOY-01', 'Marca', '/Lácteos/', $2, 5.00, 4.50, now())
     RETURNING id`,
    [comercioId, `https://tester.invalid/deploy01/${Date.now()}/p`],
  );
  return rows[0].id;
}

/** Variables que faltan: la suite queda NO EJECUTADA (encargo, punto 5). */
function exigirVariables() {
  const faltan = variablesFaltantes(VARIABLES_NECESARIAS);
  if (faltan.length) {
    throw new Error(
      `NO EJECUTADA: faltan en .env ${faltan.join(', ')}. Los usuarios los crea el humano con ` +
        'db/setup-local.sql (decisión 13).',
    );
  }
}

async function conectarONoEjecutada(variables) {
  try {
    return await conectarComo(variables);
  } catch (error) {
    throw new Error(
      `NO EJECUTADA: no se pudo conectar a ${BASE_DE_PRUEBAS} con ${variables.usuario} ` +
        `(${error.message}). El humano debe ejecutar db/setup-local.sql (decisión 13).`,
    );
  }
}

describe('[DEPLOY-01 A] usuarios de base de datos separados', () => {
  let api;
  let scraper;

  beforeAll(async () => {
    exigirVariables();
    await exigirTablasHu01();
    api = await conectarONoEjecutada(VARIABLES_API);
    scraper = await conectarONoEjecutada(VARIABLES_SCRAPER);
  });

  afterAll(async () => {
    if (api) await api.end();
    if (scraper) await scraper.end();
  });

  test(`[A] ${VARIABLES_API.usuario} es ${USUARIO_API} y ${VARIABLES_SCRAPER.usuario} es ${USUARIO_SCRAPER} (nombres que no se negocian)`, async () => {
    expect((await api.query('SELECT current_user AS u')).rows[0].u).toBe(USUARIO_API);
    expect((await scraper.query('SELECT current_user AS u')).rows[0].u).toBe(USUARIO_SCRAPER);
  });

  test(`[A, decisión 2] ${USUARIO_DUENO} sigue siendo dueño de ${TABLA_COMERCIO} y ${TABLA_PUBLICACION}`, async () => {
    const { rows } = await api.query(
      `SELECT tablename, tableowner FROM pg_tables
        WHERE schemaname = current_schema() AND tablename = ANY($1) ORDER BY tablename`,
      [[TABLA_COMERCIO, TABLA_PUBLICACION]],
    );

    expect(rows).toEqual([
      { tablename: TABLA_COMERCIO, tableowner: USUARIO_DUENO },
      { tablename: TABLA_PUBLICACION, tableowner: USUARIO_DUENO },
    ]);
  });

  describe(`[A1] ${USUARIO_API} solo lee`, () => {
    test.each([TABLA_PUBLICACION, TABLA_COMERCIO])('SELECT en %s funciona', async (tabla) => {
      expect(await intentar(api, `SELECT * FROM ${tabla} LIMIT 1`)).toMatchObject({ ok: true });
    });

    test.each([
      [
        `INSERT en ${TABLA_PUBLICACION}`,
        `INSERT INTO ${TABLA_PUBLICACION} (comercio_id, nombre_original, url, precio_regular, fecha_captura)
         VALUES (-1, 'x', 'https://tester.invalid/a1/p', 1, now())`,
      ],
      [
        `UPDATE en ${TABLA_PUBLICACION}`,
        `UPDATE ${TABLA_PUBLICACION} SET marca = marca WHERE id < 0`,
      ],
      [`DELETE en ${TABLA_PUBLICACION}`, `DELETE FROM ${TABLA_PUBLICACION} WHERE id < 0`],
      [
        `INSERT en ${TABLA_COMERCIO}`,
        `INSERT INTO ${TABLA_COMERCIO} (slug, nombre, activo) VALUES ('${SLUG_DE_PRUEBA}-a1', 'x', false)`,
      ],
      [`UPDATE en ${TABLA_COMERCIO}`, `UPDATE ${TABLA_COMERCIO} SET nombre = nombre WHERE id < 0`],
      [`DELETE en ${TABLA_COMERCIO}`, `DELETE FROM ${TABLA_COMERCIO} WHERE id < 0`],
    ])(`%s falla con ${CODIGO_SIN_PERMISO}`, async (_caso, sql) => {
      expect(await intentar(api, sql)).toMatchObject({ ok: false, codigo: CODIGO_SIN_PERMISO });
    });
  });

  describe(`[A2] ${USUARIO_SCRAPER} escribe precios pero no borra`, () => {
    test.each([TABLA_PUBLICACION, TABLA_COMERCIO])('SELECT en %s funciona', async (tabla) => {
      expect(await intentar(scraper, `SELECT * FROM ${tabla} LIMIT 1`)).toMatchObject({ ok: true });
    });

    test(`INSERT en ${TABLA_COMERCIO} y en ${TABLA_PUBLICACION} funciona`, async () => {
      const resultado = await enTransaccionDeshecha(scraper, async (cliente) => {
        const comercioId = await insertarComercio(cliente);
        const publicacionId = await insertarPublicacion(cliente, comercioId);
        return { comercioId, publicacionId };
      });

      expect(resultado).toMatchObject({
        ok: true,
        valor: { comercioId: expect.anything(), publicacionId: expect.anything() },
      });
    });

    test(`UPDATE en ${TABLA_COMERCIO} y en ${TABLA_PUBLICACION} funciona (sobre filas que acaba de insertar)`, async () => {
      const resultado = await enTransaccionDeshecha(scraper, async (cliente) => {
        const comercioId = await insertarComercio(cliente);
        const publicacionId = await insertarPublicacion(cliente, comercioId);
        const comercio = await cliente.query(
          `UPDATE ${TABLA_COMERCIO} SET nombre = 'Comercio actualizado' WHERE id = $1`,
          [comercioId],
        );
        const publicacion = await cliente.query(
          `UPDATE ${TABLA_PUBLICACION} SET precio_regular = 6.00, precio_oferta = NULL,
                  fecha_captura = now() WHERE id = $1`,
          [publicacionId],
        );
        return { comercio: comercio.rowCount, publicacion: publicacion.rowCount };
      });

      expect(resultado).toEqual({ ok: true, valor: { comercio: 1, publicacion: 1 } });
    });

    test.each([TABLA_PUBLICACION, TABLA_COMERCIO])(
      `DELETE en %s falla con ${CODIGO_SIN_PERMISO} (decisión 6 de HU-01: no se borra)`,
      async (tabla) => {
        expect(await intentar(scraper, `DELETE FROM ${tabla} WHERE id < 0`)).toMatchObject({
          ok: false,
          codigo: CODIGO_SIN_PERMISO,
        });
      },
    );
  });

  describe('[A3] nadie más cambia el esquema', () => {
    test.each([
      [USUARIO_API, () => api],
      [USUARIO_SCRAPER, () => scraper],
    ])(`%s: CREATE TABLE falla con ${CODIGO_SIN_PERMISO}`, async (_usuario, cliente) => {
      expect(await intentar(cliente(), 'CREATE TABLE tester_deploy01_a3 (id int)')).toMatchObject({
        ok: false,
        codigo: CODIGO_SIN_PERMISO,
      });
    });
  });
});

describe('[DEPLOY-01 A] db/setup-local.sql no tiene contraseñas escritas', () => {
  test('ninguna contraseña local de .env aparece en el archivo (llegan como variables de psql)', () => {
    exigirVariables();
    expect(fs.existsSync(ARCHIVOS.setupLocal)).toBe(true);
    const env = entorno();
    const contenido = fs.readFileSync(ARCHIVOS.setupLocal, 'utf8');
    const claves = [VARIABLES_API.clave, VARIABLES_SCRAPER.clave, 'DB_PASSWORD']
      .map((variable) => env[variable])
      .filter((valor) => valor && valor.length >= 4);

    // Si falla, no se imprime la contraseña: solo cuántas aparecen.
    expect(claves.filter((clave) => contenido.includes(clave)).length).toBe(0);
  });
});
