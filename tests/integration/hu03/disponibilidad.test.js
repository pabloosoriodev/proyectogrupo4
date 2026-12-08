'use strict';

/**
 * Contrato HU-03 v3, comportamiento G1 (base caída) y G6 (con los scrapers fallando).
 */

const {
  RUTA_PRODUCTOS,
  RUTA_CATEGORIAS,
  MENSAJE_NO_DISPONIBLE,
} = require('../../fixtures/hu03/contratoHu03');
const { HOST_LOCAL, HOST_SIN_RESPUESTA, puertoCerrado } = require('../../fixtures/red');
const { erroresContraOpenapi } = require('../../helpers/esquemaOpenapi');
const { iniciarApiHu03, pedir } = require('../../helpers/apiHu03');
const { exigirBaseHu03, limpiarHu03, sembrar } = require('../../helpers/baseHu03');
const { prepararEscenarioHu02, prod, catalogoDe } = require('../../helpers/escenarioHu02');

jest.setTimeout(180000);

const DB_CONNECT_TIMEOUT_MS = 2000;
const MARGEN_MS = 1000;

describe('[HU-03 G] disponibilidad', () => {
  beforeAll(exigirBaseHu03);
  afterEach(limpiarHu03);

  describe('[G1] base caída → 503 { "message": "Servicio no disponible." } en las dos rutas, sin quedar colgada', () => {
    const escenarios = [
      [
        'la base rechaza la conexión',
        async () => ({ DB_HOST: HOST_LOCAL, DB_PORT: String(await puertoCerrado()) }),
      ],
      ['la base no responde', async () => ({ DB_HOST: HOST_SIN_RESPUESTA, DB_PORT: '5432' })],
    ];

    test.each(escenarios)('%s', async (_caso, destino) => {
      const api = await iniciarApiHu03({
        entorno: { ...(await destino()), DB_CONNECT_TIMEOUT_MS: String(DB_CONNECT_TIMEOUT_MS) },
      });
      try {
        for (const ruta of [`${RUTA_PRODUCTOS}?q=leche`, RUTA_CATEGORIAS]) {
          const respuesta = await pedir(ruta);

          expect(respuesta.status).toBe(503);
          expect(respuesta.cuerpo).toEqual({ message: MENSAJE_NO_DISPONIBLE });
          expect(respuesta.duracionMs).toBeLessThan(DB_CONNECT_TIMEOUT_MS + MARGEN_MS);
          const patron = ruta.startsWith(RUTA_PRODUCTOS) ? RUTA_PRODUCTOS : RUTA_CATEGORIAS;
          expect(erroresContraOpenapi(patron, 503, respuesta.cuerpo)).toEqual([]);
        }
      } finally {
        await api.detener();
      }
    });
  });

  test('[G6] con la actualización diaria fallando por completo, la API sigue respondiendo con los últimos precios', async () => {
    await limpiarHu03();
    await sembrar({
      grupos: [
        {
          nombre: 'Leche Gloria Entera 400 g',
          marca: 'Gloria',
          publicaciones: [{ comercio: 'wong', regular: 4.9 }],
        },
      ],
    });
    const api = await iniciarApiHu03();
    const caen = () => ({ status: 500 });
    const escenario = await prepararEscenarioHu02({
      comercios: [
        { clave: 'wong', catalogo: catalogoDe(prod('Leche Gloria', 'Gloria')), alBuscar: caen },
        { clave: 'plazaVea', catalogo: catalogoDe(prod('Leche Gloria', 'Gloria')), alBuscar: caen },
      ],
    });
    try {
      const antes = await pedir(`${RUTA_PRODUCTOS}?q=leche`);

      const ejecucion = await escenario.ejecutar();
      const despues = await pedir(`${RUTA_PRODUCTOS}?q=leche`);

      expect(ejecucion.codigo).toBe(0);
      expect(antes.cuerpo.productos).toHaveLength(1);
      expect(despues.status).toBe(200);
      expect(despues.cuerpo).toEqual(antes.cuerpo);
    } finally {
      await escenario.cerrar();
      await api.detener();
    }
  });
});
