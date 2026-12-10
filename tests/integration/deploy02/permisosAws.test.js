'use strict';

/**
 * Contrato DEPLOY-02 v2, sección B: usuarios y permisos que deja `db/setup-aws.sql`, observados
 * conectándose como cada usuario (códigos `42501`), con `has_table_privilege`, `pg_default_acl` y
 * `pg_roles`. Base temporal propia; nunca se llama a AWS.
 */

const {
  USUARIOS,
  CODIGO_SIN_PERMISO,
  TABLA_MIGRACIONES,
  MIGRACIONES_EXISTENTES,
} = require('../../fixtures/deploy02/contratoDeploy02');
const { crearEntorno } = require('../../helpers/baseDeploy02');

jest.setTimeout(300000);

const entorno = crearEntorno('comparador_deploy02_b');

const INSERT_PUBLICACION =
  "INSERT INTO publicacion (comercio_id, nombre_original, url, precio_regular, fecha_captura) VALUES (1, 'x', 'x', 1, now())";

describe('[DEPLOY-02 B] usuarios y permisos', () => {
  beforeAll(async () => {
    entorno.antes();
    await entorno.prepararCompleto();
  });
  afterAll(entorno.despues);

  test('[B1] comparador_api: SELECT funciona; INSERT, UPDATE y DELETE en publicacion fallan con 42501', async () => {
    await entorno.conUsuario('api', async (cliente) => {
      const lectura = await cliente.query('SELECT count(*)::int AS total FROM publicacion');
      expect(lectura.rows[0].total).toBeGreaterThanOrEqual(0);

      for (const sentencia of [
        INSERT_PUBLICACION,
        'UPDATE publicacion SET precio_regular = 1 WHERE false',
        'DELETE FROM publicacion WHERE false',
      ]) {
        expect({ sentencia, codigo: await entorno.codigoDeError(cliente, sentencia) }).toEqual({
          sentencia,
          codigo: CODIGO_SIN_PERMISO,
        });
      }
    });
    expect(entorno.tiene('api', 'publicacion', 'SELECT')).toBe(true);
    for (const permiso of ['INSERT', 'UPDATE', 'DELETE']) {
      expect({ permiso, tiene: entorno.tiene('api', 'publicacion', permiso) }).toEqual({
        permiso,
        tiene: false,
      });
    }
  });

  test('[B2] comparador_scraper: SELECT, INSERT y UPDATE en comercio y publicacion funcionan; DELETE en publicacion falla con 42501', async () => {
    await entorno.conUsuario('scraper', async (cliente) => {
      await cliente.query('BEGIN');
      try {
        await cliente.query('SELECT count(*) FROM comercio');
        await cliente.query('SELECT count(*) FROM publicacion');
        const { rows } = await cliente.query(
          "INSERT INTO comercio (slug, nombre, activo) VALUES ('deploy02-prueba', 'Prueba DEPLOY-02', true) RETURNING id",
        );
        await cliente.query('UPDATE comercio SET nombre = $2 WHERE id = $1', [rows[0].id, 'Otro']);
        const publicacion = await cliente.query(
          `INSERT INTO publicacion
             (comercio_id, nombre_original, marca, categoria_origen, url, precio_regular, precio_oferta, fecha_captura)
           VALUES ($1, 'Producto de prueba', 'Marca', '/Categoria/', 'https://prueba.test/p', 5.90, 4.90, now())
           RETURNING id`,
          [rows[0].id],
        );
        const actualizadas = await cliente.query(
          'UPDATE publicacion SET precio_regular = 6.50 WHERE id = $1',
          [publicacion.rows[0].id],
        );
        expect(actualizadas.rowCount).toBe(1);
      } finally {
        await cliente.query('ROLLBACK');
      }
      expect(await entorno.codigoDeError(cliente, 'DELETE FROM publicacion WHERE false')).toBe(
        CODIGO_SIN_PERMISO,
      );
    });
    for (const tabla of ['comercio', 'publicacion']) {
      for (const permiso of ['SELECT', 'INSERT', 'UPDATE']) {
        expect({ tabla, permiso, tiene: entorno.tiene('scraper', tabla, permiso) }).toEqual({
          tabla,
          permiso,
          tiene: true,
        });
      }
    }
    expect(entorno.tiene('scraper', 'publicacion', 'DELETE')).toBe(false);
  });

  test.each(['api', 'scraper'])(
    '[B3] como comparador_%s: CREATE TABLE falla con 42501',
    async (rol) => {
      await entorno.conUsuario(rol, async (cliente) => {
        const tabla = `deploy02_prueba_${rol}`;
        try {
          expect(await entorno.codigoDeError(cliente, `CREATE TABLE ${tabla} (id int)`)).toBe(
            CODIGO_SIN_PERMISO,
          );
        } finally {
          await entorno.codigoDeError(cliente, `DROP TABLE IF EXISTS ${tabla}`);
        }
      });
    },
  );

  test('[B4] una tabla creada por comparador_migraciones queda legible para la API y escribible por el scraper (sin DELETE)', async () => {
    await entorno.conUsuario('migraciones', (cliente) =>
      cliente.query('CREATE TABLE nueva (id int)'),
    );
    try {
      const esperado = {
        api: { SELECT: true, INSERT: false, UPDATE: false, DELETE: false },
        scraper: { SELECT: true, INSERT: true, UPDATE: true, DELETE: false },
      };
      for (const [rol, permisos] of Object.entries(esperado)) {
        for (const [permiso, debe] of Object.entries(permisos)) {
          expect({ rol, permiso, tiene: entorno.tiene(rol, 'nueva', permiso) }).toEqual({
            rol,
            permiso,
            tiene: debe,
          });
        }
      }
      await entorno.conUsuario('api', async (cliente) => {
        await cliente.query('SELECT count(*) FROM nueva');
        expect(await entorno.codigoDeError(cliente, 'INSERT INTO nueva VALUES (1)')).toBe(
          CODIGO_SIN_PERMISO,
        );
        expect(await entorno.codigoDeError(cliente, 'DELETE FROM nueva')).toBe(CODIGO_SIN_PERMISO);
      });
      await entorno.conUsuario('scraper', async (cliente) => {
        await cliente.query('BEGIN');
        try {
          await cliente.query('SELECT count(*) FROM nueva');
          await cliente.query('INSERT INTO nueva VALUES (1)');
          await cliente.query('UPDATE nueva SET id = 2');
        } finally {
          await cliente.query('ROLLBACK');
        }
        expect(await entorno.codigoDeError(cliente, 'DELETE FROM nueva')).toBe(CODIGO_SIN_PERMISO);
      });
    } finally {
      await entorno.conUsuario('migraciones', (cliente) =>
        cliente.query('DROP TABLE IF EXISTS nueva'),
      );
    }
  });

  test(`[B5] ${TABLA_MIGRACIONES} protegida: tras la primera migración y volver a ejecutar el script, API y scraper no tienen ningún permiso`, async () => {
    const permisos = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];

    for (const rol of ['api', 'scraper']) {
      for (const permiso of permisos) {
        expect({ rol, permiso, tiene: entorno.tiene(rol, TABLA_MIGRACIONES, permiso) }).toEqual({
          rol,
          permiso,
          tiene: false,
        });
      }
      await entorno.conUsuario(rol, async (cliente) => {
        expect(await entorno.codigoDeError(cliente, `SELECT 1 FROM ${TABLA_MIGRACIONES}`)).toBe(
          CODIGO_SIN_PERMISO,
        );
      });
    }
  });

  test('[B7] comparador_migraciones migra: las 5 migraciones existentes se aplican y las tablas son suyas', async () => {
    const aplicadas = entorno.adminJson(`SELECT count(*) FROM ${TABLA_MIGRACIONES}`);
    const duenos = entorno.adminJson(
      `SELECT coalesce(json_agg(DISTINCT pg_get_userbyid(relowner)), '[]'::json) FROM pg_class
        WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'`,
    );

    expect(Number(aplicadas)).toBe(MIGRACIONES_EXISTENTES);
    expect(duenos).toEqual([USUARIOS.migraciones]);
  });

  test('[B8] ninguno de los tres roles es SUPERUSER, CREATEDB ni CREATEROLE', () => {
    const roles = entorno.foto().roles;

    expect(roles.map(({ rolname }) => rolname).sort()).toEqual(Object.values(USUARIOS).sort());
    for (const rol of roles) {
      expect({
        rol: rol.rolname,
        rolsuper: rol.rolsuper,
        rolcreatedb: rol.rolcreatedb,
        rolcreaterole: rol.rolcreaterole,
      }).toEqual({ rol: rol.rolname, rolsuper: false, rolcreatedb: false, rolcreaterole: false });
    }
  });

  test('[B9] las reglas por defecto son FOR ROLE comparador_migraciones (no comparador_app) y dan el permiso mínimo', () => {
    const reglas = entorno.foto().porDefecto;

    expect(reglas.length).toBeGreaterThan(0);
    expect([...new Set(reglas.map(({ rol }) => rol))]).toEqual([USUARIOS.migraciones]);
    const tablas = reglas.find(({ tipo, esquema }) => tipo === 'r' && esquema === 'public');
    expect(tablas.acl).toContain(`${USUARIOS.api}=r/${USUARIOS.migraciones}`);
    expect(tablas.acl).toContain(`${USUARIOS.scraper}=arw/${USUARIOS.migraciones}`);
  });

  // Va al final: toca permisos a mano y vuelve a ejecutar el script.
  test('[B6] se quitan permisos de más: INSERT dado a mano a comparador_api desaparece al volver a ejecutar', () => {
    entorno.admin(`GRANT INSERT ON publicacion TO ${USUARIOS.api}`);
    expect(entorno.tiene('api', 'publicacion', 'INSERT')).toBe(true);

    const ejecucion = entorno.ejecutarSetup();

    expect({ codigo: ejecucion.codigo, salida: ejecucion.salida }).toMatchObject({ codigo: 0 });
    expect(entorno.tiene('api', 'publicacion', 'INSERT')).toBe(false);
    expect(entorno.tiene('api', 'publicacion', 'SELECT')).toBe(true);
  });
});
