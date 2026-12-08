'use strict';

/**
 * Contrato HU-02, comportamiento N: normalización (N1–N7). Se observa en `producto_grupo` y en
 * `publicacion.nombre_normalizado` después de `npm run scrape:local`.
 */

const { UNIDADES_BASE } = require('../../fixtures/hu02/contratoHu02');
const {
  SLUG_A,
  SLUG_B,
  prod,
  catalogoDe,
  exigirBaseHu02,
  contextoDeSuite,
  ejecutarBien,
} = require('../../helpers/escenarioHu02');
const { partirDeBaseLimpiaHu02, publicacionesConGrupo } = require('../../helpers/baseHu02');

jest.setTimeout(180000);

describe('[HU-02 N] normalización', () => {
  const ctx = contextoDeSuite();

  beforeAll(exigirBaseHu02);
  beforeEach(partirDeBaseLimpiaHu02);
  afterEach(ctx.cerrarTodo);

  async function guardarUno(nombre, marca) {
    const escenario = await ctx.preparar({
      comercios: [{ clave: 'wong', catalogo: catalogoDe(prod(nombre, marca)) }],
    });
    await ejecutarBien(escenario);
    const filas = await publicacionesConGrupo(SLUG_A);
    expect(filas).toHaveLength(1);
    return filas[0];
  }

  test.each([
    ['N1 litros con punto', 'Coca Cola 1.5L', 'Coca Cola', 1500, 'ml'],
    ['N2 litros con coma y espacio', 'Gaseosa Coca-Cola 1,5 L', 'Coca-Cola', 1500, 'ml'],
    ['N3 mililitros', 'Coca Cola 1500 ml', 'Coca Cola', 1500, 'ml'],
    ['N4 kilos', 'Arroz Costeño 1 kg', 'Costeño', 1000, 'g'],
  ])(
    '[%s] "%s" → el grupo tiene tamano_valor %i y tamano_unidad %s',
    async (_caso, nombre, marca, valor, unidad) => {
      const fila = await guardarUno(nombre, marca);

      expect(fila.grupo_id).not.toBeNull();
      expect(fila.tamano_valor).toBe(valor);
      expect(fila.tamano_unidad).toBe(unidad);
      expect(UNIDADES_BASE).toContain(fila.tamano_unidad);
    },
  );

  test.each([
    ['sinónimo lts', 'Aceite Primor 2 lts', 'Primor', 2000, 'ml'],
    ['sinónimo litros', 'Aceite Primor 1 litros', 'Primor', 1000, 'ml'],
    ['sinónimo cc', 'Gaseosa Inca Kola 500 cc', 'Inca Kola', 500, 'ml'],
    ['sinónimo kilos', 'Azúcar Rubia 2 kilos', 'Cartavio', 2000, 'g'],
    ['sinónimo gr', 'Atún Florida 170 gr', 'Florida', 170, 'g'],
    ['sinónimo gramos', 'Atún Florida 170 gramos', 'Florida', 170, 'g'],
    ['sinónimo und', 'Papel Higiénico Elite 4 und', 'Elite', 4, 'u'],
    ['sinónimo unidades', 'Papel Higiénico Elite 4 unidades', 'Elite', 4, 'u'],
  ])('[N, decisión 2] %s: "%s" → %i %s', async (_caso, nombre, marca, valor, unidad) => {
    const fila = await guardarUno(nombre, marca);

    expect(fila.tamano_valor).toBe(valor);
    expect(fila.tamano_unidad).toBe(unidad);
  });

  test('[N5] brand "COSTEÑO" en un comercio y "Costeño" en otro → misma marca_normalizada "costeno"', async () => {
    const escenario = await ctx.preparar({
      comercios: [
        { clave: 'wong', catalogo: catalogoDe(prod('Arroz Extra 1 kg', 'COSTEÑO')) },
        { clave: 'plazaVea', catalogo: catalogoDe(prod('Arroz Superior 5 kg', 'Costeño')) },
      ],
    });
    await ejecutarBien(escenario);

    const [deWong] = await publicacionesConGrupo(SLUG_A);
    const [dePlazaVea] = await publicacionesConGrupo(SLUG_B);
    expect(deWong.marca_normalizada).toBe('costeno');
    expect(dePlazaVea.marca_normalizada).toBe('costeno');
  });

  test('[N6] brand "Coca-Cola" y brand "Coca Cola" → misma marca_normalizada "coca cola"', async () => {
    const escenario = await ctx.preparar({
      comercios: [
        { clave: 'wong', catalogo: catalogoDe(prod('Bebida cola 1 L', 'Coca-Cola')) },
        { clave: 'plazaVea', catalogo: catalogoDe(prod('Bebida cola 3 L', 'Coca Cola')) },
      ],
    });
    await ejecutarBien(escenario);

    const [deWong] = await publicacionesConGrupo(SLUG_A);
    const [dePlazaVea] = await publicacionesConGrupo(SLUG_B);
    expect(deWong.marca_normalizada).toBe('coca cola');
    expect(dePlazaVea.marca_normalizada).toBe('coca cola');
  });

  describe('[N7] nombre_normalizado guardado', () => {
    const FORMATO = /^[a-z0-9]+( [a-z0-9]+)*$/;

    test('no es nulo y es solo minúsculas, dígitos y espacios simples, sin espacios al inicio ni al final', async () => {
      const nombres = [
        ['Azúcar Rubia ¡Súper! 1,5 Kg', 'Cartavio'],
        ['  LECHE   Gloria — Entera (1 L)  ', 'Gloria'],
        ['Coca-Cola 1.5L', 'Coca Cola'],
        ['Ñandú Pañales #3', ''],
      ];
      const escenario = await ctx.preparar({
        comercios: [
          {
            clave: 'wong',
            catalogo: catalogoDe(...nombres.map(([nombre, marca]) => prod(nombre, marca))),
          },
        ],
      });
      await ejecutarBien(escenario);

      const filas = await publicacionesConGrupo(SLUG_A);
      expect(filas).toHaveLength(nombres.length);
      for (const fila of filas) {
        expect(fila.nombre_normalizado).not.toBeNull();
        expect(fila.nombre_normalizado).toMatch(FORMATO);
      }
    });

    test('formato exacto (decisión 3): minúsculas, sin tildes, signos como espacio, espacios colapsados y recortados', async () => {
      const nombre = '  ÁRROZ   Costeño – Extra!!  ';
      const fila = await guardarUno(nombre, 'Costeño');

      expect(fila.nombre_normalizado).toBe('arroz costeno extra');
    });
  });
});
