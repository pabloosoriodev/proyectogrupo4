'use strict';

/**
 * Contrato HU-03 v3, comportamiento F (`GET /v1/categorias`) y su parte de G (CORS, contrato).
 */

const { RUTA_CATEGORIAS } = require('../../fixtures/hu03/contratoHu03');
const { ORIGEN_CORS_DE_PRUEBA } = require('../../fixtures/contrato');
const { erroresContraOpenapi } = require('../../helpers/esquemaOpenapi');
const { iniciarApiHu03, pedir } = require('../../helpers/apiHu03');
const { exigirBaseHu03, limpiarHu03, sembrar } = require('../../helpers/baseHu03');

jest.setTimeout(180000);

const publicacion = [{ comercio: 'wong', regular: 5 }];

describe('[HU-03 F] GET /v1/categorias', () => {
  let api;

  beforeAll(async () => {
    await exigirBaseHu03();
    await limpiarHu03();
    api = await iniciarApiHu03();
  });
  afterAll(async () => {
    if (api) await api.detener();
    await limpiarHu03();
  });
  beforeEach(limpiarHu03);

  test('[F3] sin categorías → 200 con []', async () => {
    const respuesta = await pedir(RUTA_CATEGORIAS);

    expect(respuesta.status).toBe(200);
    expect(respuesta.cuerpo).toEqual([]);
    expect(erroresContraOpenapi(RUTA_CATEGORIAS, 200, respuesta.cuerpo)).toEqual([]);
  });

  test('[F1] lista { id, nombre } ordenada por nombre ascendente, con id en texto', async () => {
    await sembrar({
      grupos: [
        { nombre: 'Yogurt A', categoria: 'Lácteos', publicaciones: publicacion },
        { nombre: 'Arroz A', categoria: 'Abarrotes', publicaciones: publicacion },
        { nombre: 'Pan A', categoria: 'Panadería', publicaciones: publicacion },
        { nombre: 'Gaseosa A', categoria: 'Bebidas', publicaciones: publicacion },
      ],
    });

    const respuesta = await pedir(RUTA_CATEGORIAS);

    expect(respuesta.status).toBe(200);
    expect(respuesta.cuerpo.map(({ nombre }) => nombre)).toEqual([
      'Abarrotes',
      'Bebidas',
      'Lácteos',
      'Panadería',
    ]);
    for (const categoria of respuesta.cuerpo) {
      expect(Object.keys(categoria).sort()).toEqual(['id', 'nombre']);
      expect(typeof categoria.id).toBe('string');
    }
    expect(erroresContraOpenapi(RUTA_CATEGORIAS, 200, respuesta.cuerpo)).toEqual([]);
  });

  test('[F2] una categoría sin ningún grupo con publicaciones activas no aparece', async () => {
    await sembrar({
      comercios: [
        { slug: 'wong', nombre: 'Wong', activo: true },
        { slug: 'inactivo-prueba', nombre: 'Inactivo', activo: false },
      ],
      grupos: [
        { nombre: 'Con precio', categoria: 'Lácteos', publicaciones: publicacion },
        {
          nombre: 'Solo inactivo',
          categoria: 'Solo inactivos',
          publicaciones: [{ comercio: 'inactivo-prueba', regular: 3 }],
        },
        { nombre: 'Sin publicaciones', categoria: 'Sin publicaciones' },
      ],
    });

    const respuesta = await pedir(RUTA_CATEGORIAS);

    expect(respuesta.cuerpo.map(({ nombre }) => nombre)).toEqual(['Lácteos']);
  });

  test('[F4, G3] sin cabeceras de autorización → 200, con Access-Control-Allow-Origin = CORS_ALLOWED_ORIGIN', async () => {
    const respuesta = await pedir(RUTA_CATEGORIAS, { origen: ORIGEN_CORS_DE_PRUEBA });

    expect(respuesta.status).toBe(200);
    expect(respuesta.cabeceras.get('access-control-allow-origin')).toBe(ORIGEN_CORS_DE_PRUEBA);
  });

  test('[G4] POST /v1/categorias → 404 { "message": "Not Found" }', async () => {
    const respuesta = await pedir(RUTA_CATEGORIAS, { metodo: 'POST' });

    expect(respuesta.status).toBe(404);
    expect(respuesta.cuerpo).toEqual({ message: 'Not Found' });
  });
});
