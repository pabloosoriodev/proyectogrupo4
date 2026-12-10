'use strict';

/**
 * Contrato DEPLOY-02 v2, sección A: `db/setup-aws.sql` ejecutado con `psql` como un maestro
 * `CREATEROLE` sin superusuario (decisión 6), sobre una base temporal. Nunca se llama a AWS.
 */

const fs = require('fs');
const {
  ARCHIVO_SCRIPT,
  USUARIOS,
  VARIABLES_CONTRASENA,
  BASE_POR_DEFECTO,
  mensajeFalta,
} = require('../../fixtures/deploy02/contratoDeploy02');
const { crearEntorno, RUTA_SCRIPT } = require('../../helpers/baseDeploy02');

jest.setTimeout(240000);

const entorno = crearEntorno('comparador_deploy02_a');

describe('[DEPLOY-02 A] db/setup-aws.sql: el script y sus entradas', () => {
  beforeAll(entorno.antes);
  afterAll(entorno.despues);

  describe('[A1] contraseñas por variable', () => {
    test('con las tres variables crea los tres usuarios y cada uno entra con su contraseña', async () => {
      const ejecucion = entorno.ejecutarSetup();

      expect({ codigo: ejecucion.codigo, salida: ejecucion.salida }).toMatchObject({ codigo: 0 });
      const roles = entorno.foto().roles.map(({ rolname }) => rolname);
      expect(roles).toEqual(expect.arrayContaining(Object.values(USUARIOS)));
      for (const rol of Object.keys(USUARIOS)) {
        const entra = await entorno.conUsuario(rol, (cliente) => cliente.query('SELECT 1 AS uno'));
        expect(entra.rows[0].uno).toBe(1);
      }
    });

    test('ninguna contraseña aparece en el archivo (ni como literal ni como valor usado)', () => {
      const texto = fs.readFileSync(RUTA_SCRIPT, 'utf8');

      for (const contrasena of Object.values(entorno.claves())) {
        expect(texto).not.toContain(contrasena);
      }
      // Una contraseña escrita a mano sería `PASSWORD '<texto>'`; con psql va como `:'variable'`.
      expect(texto).not.toMatch(/PASSWORD\s+'/i);
    });
  });

  describe('[A2] falta una variable', () => {
    let antes;
    beforeAll(() => {
      expect(entorno.ejecutarSetup().codigo).toBe(0);
      antes = entorno.foto();
    });

    test.each(Object.values(VARIABLES_CONTRASENA))(
      'sin %s imprime el mensaje exacto y no cambia nada (ni roles, ni contraseñas, ni permisos)',
      (variable) => {
        const ejecucion = entorno.ejecutarSetup({
          omitir: [variable],
          contrasenas: {
            api: 'otra-api-a2',
            scraper: 'otra-scraper-a2',
            migraciones: 'otra-mig-a2',
          },
        });

        expect(ejecucion.salida).toContain(mensajeFalta(variable));
        expect(entorno.foto()).toEqual(antes);
      },
    );
  });

  describe('[A3] base elegible', () => {
    test('con -v db_name aplica todo sobre esa base: la deja a nombre de comparador_migraciones', () => {
      const ejecucion = entorno.ejecutarSetup();

      expect(ejecucion.codigo).toBe(0);
      const foto = entorno.foto();
      expect(foto.base.dueno).toBe(USUARIOS.migraciones);
      // PostgreSQL 15+: `public` es de `pg_database_owner`, que es el dueño de la base (migraciones).
      expect([USUARIOS.migraciones, 'pg_database_owner']).toContain(foto.esquema.dueno);
    });

    test('no toca ninguna otra base del cluster (comparador_test, comparador_dev, …)', () => {
      const otras = entorno.otrasBases();

      expect(entorno.ejecutarSetup().codigo).toBe(0);

      expect(entorno.otrasBases()).toEqual(otras);
    });

    test(`por defecto la base es ${BASE_POR_DEFECTO} (solo por texto: ejecutarlo sin db_name tocaría la base real)`, () => {
      const texto = fs.readFileSync(RUTA_SCRIPT, 'utf8');

      expect(texto).toContain(BASE_POR_DEFECTO);
    });
  });

  describe('[A4] idempotente', () => {
    test('dos ejecuciones seguidas terminan sin errores y dejan lo mismo (salvo el hash de las contraseñas)', async () => {
      const primera = entorno.ejecutarSetup();
      const trasPrimera = entorno.foto({ conContrasenas: false });
      const segunda = entorno.ejecutarSetup();

      expect({ codigo: primera.codigo, salida: primera.salida }).toMatchObject({ codigo: 0 });
      expect({ codigo: segunda.codigo, salida: segunda.salida }).toMatchObject({ codigo: 0 });
      expect(segunda.salida).not.toMatch(/ERROR|ERROR:/);
      expect(entorno.foto({ conContrasenas: false })).toEqual(trasPrimera);
      for (const rol of Object.keys(USUARIOS)) {
        await entorno.conUsuario(rol, (cliente) => cliente.query('SELECT 1'));
      }
    });

    test('actualiza las contraseñas: la nueva entra y la anterior deja de valer', async () => {
      const nueva = 'nueva-clave-migraciones-a4';
      expect(entorno.ejecutarSetup({ contrasenas: { migraciones: nueva } }).codigo).toBe(0);

      const conNueva = await entorno.conectar(USUARIOS.migraciones, nueva);
      await conNueva.end();
      await expect(
        entorno.conUsuario('migraciones', (c) => c.query('SELECT 1')),
      ).rejects.toMatchObject({
        code: '28P01',
      });

      expect(entorno.ejecutarSetup().codigo).toBe(0);
    });
  });

  describe('[A5] se detiene ante errores', () => {
    test('si una sentencia falla (el maestro no puede crear roles) sale con código distinto de 0 y no sigue', () => {
      const antes = entorno.foto();

      const ejecucion = entorno.ejecutarSetup({ maestro: entorno.SIN_PERMISOS });

      expect(ejecucion.codigo).not.toBe(0);
      expect(entorno.foto()).toEqual(antes);
    });
  });

  describe('[A6] no crea la base', () => {
    const INEXISTENTE = 'comparador_deploy02_no_existe';

    test('con un db_name que no existe falla con un mensaje que lo nombra y no la crea', () => {
      const ejecucion = entorno.ejecutarSetup({ nombreBase: INEXISTENTE });

      expect(ejecucion.codigo).not.toBe(0);
      expect(ejecucion.salida).toContain(INEXISTENTE);
      expect(entorno.baseExiste(INEXISTENTE)).toBe(false);
    });

    test(`${ARCHIVO_SCRIPT} no contiene CREATE DATABASE (fuera de comentarios)`, () => {
      const sinComentarios = fs
        .readFileSync(RUTA_SCRIPT, 'utf8')
        .split(/\r?\n/)
        .filter((linea) => !/^\s*--/.test(linea))
        .join('\n');

      expect(sinComentarios).not.toMatch(/CREATE\s+DATABASE/i);
    });
  });
});
