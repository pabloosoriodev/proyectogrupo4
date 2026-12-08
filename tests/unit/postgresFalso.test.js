'use strict';

/** Prueba del propio arnés: el PostgreSQL falso que usan las pruebas de A4 y C4 de DEPLOY-01. */

const { Client } = require('pg');
const { iniciarPostgresFalso } = require('../helpers/postgresFalso');

jest.setTimeout(30000);

function cliente(servidor, extra = {}) {
  return new Client({
    host: servidor.host,
    port: servidor.puerto,
    user: 'usuario_de_prueba',
    password: 'clave de prueba',
    database: 'base_de_prueba',
    ssl: false,
    connectionTimeoutMillis: 5000,
    ...extra,
  });
}

describe('PostgreSQL falso', () => {
  let servidor;

  afterEach(async () => {
    if (servidor) await servidor.cerrar();
    servidor = undefined;
  });

  test('modo aceptar: registra usuario, base y contraseña, y responde SELECT 1 (consulta simple y extendida)', async () => {
    servidor = await iniciarPostgresFalso({ modo: 'aceptar' });
    const conexion = cliente(servidor);
    await conexion.connect();
    const simple = await conexion.query('SELECT 1');
    const extendida = await conexion.query('SELECT $1::int AS uno', [1]);
    const otra = await conexion.query('SET statement_timeout = 1000');
    await conexion.end();

    expect(simple.rows).toEqual([{ '?column?': 1 }]);
    expect(extendida.rows).toEqual([{ '?column?': 1 }]);
    expect(otra.command).toBe('SET');
    expect(servidor.conexiones).toEqual([
      expect.objectContaining({
        usuario: 'usuario_de_prueba',
        base: 'base_de_prueba',
        clave: 'clave de prueba',
        ssl: false,
      }),
    ]);
    expect(servidor.consultas()).toEqual([
      'SELECT 1',
      'SELECT $1::int AS uno',
      'SET statement_timeout = 1000',
    ]);
  });

  test('modo rechazar: registra las credenciales y la conexión falla con 28P01', async () => {
    servidor = await iniciarPostgresFalso({ modo: 'rechazar' });
    const conexion = cliente(servidor);

    await expect(conexion.connect()).rejects.toMatchObject({ code: '28P01' });
    expect(servidor.conexiones).toEqual([
      expect.objectContaining({ usuario: 'usuario_de_prueba', clave: 'clave de prueba' }),
    ]);
    expect(servidor.consultas()).toEqual([]);
  });
});
