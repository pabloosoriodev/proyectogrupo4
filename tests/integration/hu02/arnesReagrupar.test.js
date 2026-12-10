'use strict';

/**
 * Autoprueba del arnés de la sección RG (no es un caso del contrato): el proxy de PostgreSQL y las
 * lecturas de bloqueos funcionan como suponen las pruebas de `reagrupar.test.js`. Usa el cliente
 * `pg` directamente, no código del DEV, contra `comparador_test`. Nada de esto cambia datos: las
 * transacciones se deshacen.
 */

const { Client } = require('pg');
const { configuracionBase } = require('../../helpers/baseHu01');
const { iniciarProxyPostgres } = require('../../helpers/proxyPostgres');
const { bloqueosDeLaSesion, leerEnParalelo } = require('../../helpers/reagruparHu02');
const { exigirBaseHu02 } = require('../../helpers/escenarioHu02');

jest.setTimeout(60000);

describe('arnés de RG: proxy de PostgreSQL', () => {
  const base = configuracionBase();
  let proxy;

  beforeAll(exigirBaseHu02);
  afterEach(async () => {
    if (proxy) await proxy.cerrar();
    proxy = undefined;
  });

  const clienteViaProxy = (database = base.database) =>
    new Client({
      ...base,
      host: proxy.host,
      port: proxy.puerto,
      database,
      ssl: false,
    });

  test('corta cualquier conexión a otra base (comparador_dev) antes de llegar al servidor', async () => {
    proxy = await iniciarProxyPostgres({ hostServidor: base.host, puertoServidor: base.port });
    const pg = clienteViaProxy('comparador_dev');

    await expect(pg.connect()).rejects.toBeDefined();
    await pg.end().catch(() => undefined);

    expect(proxy.rechazadas).toEqual(['comparador_dev']);
    expect(proxy.sentencias).toEqual([]);
  });

  test('registra las sentencias y, antes del COMMIT, ve los bloqueos de la sesión y deja leer desde otra conexión', async () => {
    const revisiones = [];
    proxy = await iniciarProxyPostgres({
      hostServidor: base.host,
      puertoServidor: base.port,
      antesDeEnviar: async ({ texto, conexion }) => {
        if (!/^\s*commit\b/i.test(texto)) return;
        revisiones.push({
          ...(await bloqueosDeLaSesion(conexion.puertoLocalHaciaServidor)),
          lectura: await leerEnParalelo().then(() => 'ok'),
        });
      },
    });
    const pg = clienteViaProxy();
    await pg.connect();
    try {
      await pg.query('BEGIN');
      await pg.query('SELECT count(*) FROM publicacion');
      await pg.query('COMMIT');
    } finally {
      await pg.end();
    }

    expect(proxy.sentencias.map(({ texto }) => texto)).toEqual([
      'BEGIN',
      'SELECT count(*) FROM publicacion',
      'COMMIT',
    ]);
    expect(revisiones).toHaveLength(1);
    expect(revisiones[0].pid).not.toBeNull();
    expect(revisiones[0].bloqueos).toContainEqual({
      tabla: 'publicacion',
      modo: 'AccessShareLock',
    });
    expect(revisiones[0].lectura).toBe('ok');
  });

  test('detecta un bloqueo de tabla completa: el modo aparece y la lectura en paralelo falla por tiempo', async () => {
    const revisiones = [];
    proxy = await iniciarProxyPostgres({
      hostServidor: base.host,
      puertoServidor: base.port,
      antesDeEnviar: async ({ texto, conexion }) => {
        if (!/^\s*rollback\b/i.test(texto)) return;
        revisiones.push({
          ...(await bloqueosDeLaSesion(conexion.puertoLocalHaciaServidor)),
          lectura: await leerEnParalelo().then(
            () => 'ok',
            () => 'falló',
          ),
        });
      },
    });
    const pg = clienteViaProxy();
    await pg.connect();
    try {
      await pg.query('BEGIN');
      await pg.query('LOCK TABLE producto_grupo IN ACCESS EXCLUSIVE MODE');
      await pg.query('ROLLBACK');
    } finally {
      await pg.end();
    }

    expect(revisiones[0].bloqueos).toContainEqual({
      tabla: 'producto_grupo',
      modo: 'AccessExclusiveLock',
    });
    expect(revisiones[0].lectura).toBe('falló');
  });

  test('corta la conexión después de una escritura que deja la sesión dentro de una transacción, y el servidor la deshace', async () => {
    proxy = await iniciarProxyPostgres({
      hostServidor: base.host,
      puertoServidor: base.port,
      cortarEnTransaccionTrasEscritura: true,
    });
    const pg = clienteViaProxy();
    pg.on('error', () => {});
    await pg.connect();
    await pg.query('BEGIN');
    const resultado = await pg
      .query('UPDATE publicacion SET grupo_id = grupo_id WHERE id = -1')
      .then(
        () => 'respondió',
        () => 'cortada',
      );
    const despues = await pg.query('SELECT 1').then(
      () => 'siguió',
      () => 'sin conexión',
    );
    await pg.end().catch(() => undefined);

    expect(proxy.cortes()).toBe(1);
    // El cliente puede o no llegar a leer la respuesta del UPDATE, pero la conexión ya no sirve.
    expect(['respondió', 'cortada']).toContain(resultado);
    expect(despues).toBe('sin conexión');
  });
});
