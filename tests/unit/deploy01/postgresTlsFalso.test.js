'use strict';

/**
 * Autoprueba del arnés de DEPLOY-01, sección I: el servidor PostgreSQL falso con TLS distingue un
 * cliente que acepta el certificado de uno que lo rechaza. Usa el cliente `pg` directamente (no el
 * código del DEV), con la verificación que exige la decisión 20 (`rejectUnauthorized: true`).
 */

const fs = require('fs');
const { Client } = require('pg');
const { iniciarPostgresTlsFalso } = require('../../helpers/postgresTlsFalso');
const { RUTAS, servidor } = require('../../fixtures/deploy01/certificadosPrueba');

jest.setTimeout(30000);

function cliente(falso, ssl) {
  return new Client({
    host: falso.host,
    port: falso.puerto,
    user: 'tester_arnes',
    database: 'tester_sin_base',
    password: 'tester',
    ssl,
    connectionTimeoutMillis: 5000,
  });
}

const sslConCa = (rutaCa) => ({ ca: fs.readFileSync(rutaCa, 'utf8'), rejectUnauthorized: true });

describe('arnés: servidor PostgreSQL falso con TLS', () => {
  let falso;
  afterEach(async () => {
    if (falso) await falso.cerrar();
    falso = undefined;
  });

  test('certificado firmado por la CA configurada: TLS, inicio por TLS y SELECT 1 → 1 (simple y extendido)', async () => {
    falso = await iniciarPostgresTlsFalso(servidor('servidorA'));
    const pg = cliente(falso, sslConCa(RUTAS.caA));
    await pg.connect();
    try {
      const simple = await pg.query('SELECT 1');
      const extendido = await pg.query({ name: 'uno', text: 'SELECT 1' });
      expect(simple.rows).toEqual([{ '?column?': 1 }]);
      expect(extendido.rows).toEqual([{ '?column?': 1 }]);
    } finally {
      await pg.end();
    }

    expect(falso.conexiones).toHaveLength(1);
    expect(falso.conexiones[0]).toMatchObject({
      primerMensaje: 'SSLRequest',
      tls: true,
      inicio: { usuario: 'tester_arnes', base: 'tester_sin_base' },
      inicioPorTls: true,
      consultas: ['SELECT 1', 'SELECT 1'],
    });
  });

  test('certificado firmado por otra CA: el cliente falla con un error de certificado y el servidor no recibe inicio ni consultas', async () => {
    falso = await iniciarPostgresTlsFalso(servidor('servidorB'));
    const pg = cliente(falso, sslConCa(RUTAS.caA));

    const error = await pg.connect().then(
      () => undefined,
      (e) => e,
    );
    await pg.end().catch(() => undefined);
    await falso.esperarCierre();

    expect(error).toBeDefined();
    expect(String(error.message)).toMatch(/certificate/i);
    expect(falso.conexiones).toHaveLength(1);
    expect(falso.conexiones[0]).toMatchObject({
      primerMensaje: 'SSLRequest',
      inicio: null,
      consultas: [],
    });
  });

  test('sin SSL: el primer mensaje es StartupMessage y SELECT 1 responde', async () => {
    falso = await iniciarPostgresTlsFalso(servidor('servidorA'));
    const pg = cliente(falso, false);
    await pg.connect();
    try {
      expect((await pg.query('SELECT 1')).rows).toEqual([{ '?column?': 1 }]);
    } finally {
      await pg.end();
    }
    expect(falso.conexiones[0]).toMatchObject({
      primerMensaje: 'StartupMessage',
      tls: false,
      inicioPorTls: false,
    });
  });

  test('cualquier consulta que no sea SELECT 1 recibe un error (ningún comando avanza)', async () => {
    falso = await iniciarPostgresTlsFalso(servidor('servidorA'));
    const pg = cliente(falso, sslConCa(RUTAS.caA));
    await pg.connect();
    try {
      await expect(pg.query('CREATE TABLE x (id int)')).rejects.toMatchObject({ code: 'XX000' });
      await expect(pg.query('SELECT $1::int', [1])).rejects.toMatchObject({ code: 'XX000' });
      expect((await pg.query('SELECT 1')).rows).toEqual([{ '?column?': 1 }]);
    } finally {
      await pg.end();
    }
  });
});
