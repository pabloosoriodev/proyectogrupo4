'use strict';

/**
 * Contrato HU-02 v5: sección S (mismas palabras y mismos números, decisión 28; S1–S13), caso V9
 * (envase en un solo producto, decisión 30) y caso D5 (`palabrasVacias` inválida, decisión 31).
 *
 * Cada par usa dos comercios distintos (Wong y Plaza Vea), la misma marca y la sección D con sus
 * valores iniciales, incluida `palabrasVacias`, salvo que el caso diga otra cosa. Los nombres son
 * los ejemplos reales del contrato, servidos por la web VTEX falsa.
 */

const { NIVEL_ERROR } = require('../../fixtures/hu01/contratoHu01');
const { CLAVE_VARIANTES, CLAVE_PALABRAS_VACIAS } = require('../../fixtures/hu02/contratoHu02');
const { describirEjecucion } = require('../../helpers/scrapeLocal');
const {
  OMITIR,
  prod,
  catalogoDe,
  exigirBaseHu02,
  contextoDeSuite,
  agruparPar,
  esperarMismoGrupo,
  esperarGruposDistintos,
} = require('../../helpers/escenarioHu02');
const { partirDeBaseLimpiaHu02, similitud } = require('../../helpers/baseHu02');

jest.setTimeout(180000);

const TORTA = 'Cuisine & Co';
const ORIGENS = 'Origens';
const LAIVE = 'Laive';
const PRIMOR = 'Primor';
const GLORIA = 'Gloria';

const S1 = [
  { nombre: 'Torta Tres Leches 6 Porciones', marca: TORTA },
  { nombre: 'Torta Tres Leches 10 Porciones', marca: TORTA },
];
const S2 = [
  { nombre: 'Origens Comida para Gatos Filete de Atún con Corvina Lata 85 g', marca: ORIGENS },
  { nombre: 'Origens Comida para Gatos Filete de Atún Lata 85 g', marca: ORIGENS },
];
const S6 = [
  { nombre: 'Filete de Atún Primor 140g', marca: PRIMOR },
  { nombre: 'Filete Atún Primor 140g', marca: PRIMOR },
];
const LAIVE_LIGHT = { nombre: 'Leche Light sin Lactosa UHT LAIVE Bolsa 800ml', marca: LAIVE };
const SIXPACK = { nombre: 'Sixpack Leche Gloria Lata 390g', marca: GLORIA };

describe('[HU-02 v5] mismas palabras y mismos números', () => {
  const ctx = contextoDeSuite();

  beforeAll(exigirBaseHu02);
  beforeEach(partirDeBaseLimpiaHu02);
  afterEach(ctx.cerrarTodo);

  describe('[S] los restos deben tener las mismas palabras y los mismos números', () => {
    test('[S1] "Torta Tres Leches 6 Porciones" y "… 10 Porciones" (sin tamaño) → grupos distintos', async () => {
      const { a, b } = await agruparPar(ctx, ...S1);

      esperarGruposDistintos(a, b);
      // `resto_normalizado` es del grupo: en grupos distintos, cada uno guarda el de su producto. La
      // similitud supera 0.6: los separó la regla de palabras y números, no el umbral.
      expect(await similitud(a.resto_normalizado, b.resto_normalizado)).toBeGreaterThan(0.6);
    });

    test('[S2] la lata de atún "con Corvina" y la sola (85 g) → grupos distintos ("corvina" no es variante)', async () => {
      const { a, b } = await agruparPar(ctx, ...S2);

      esperarGruposDistintos(a, b);
      // `resto_normalizado` es del grupo: en grupos distintos, cada uno guarda el de su producto. La
      // similitud supera 0.6: los separó la regla de palabras y números, no el umbral.
      expect(await similitud(a.resto_normalizado, b.resto_normalizado)).toBeGreaterThan(0.6);
    });

    test('[S3] "Torta Tres Leches Café 10 Porciones" y "Torta Tres Leches de Sauco 10 Porciones" → grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Torta Tres Leches Café 10 Porciones', marca: TORTA },
        { nombre: 'Torta Tres Leches de Sauco 10 Porciones', marca: TORTA },
      );

      esperarGruposDistintos(a, b);
    });

    test('[S4] sin la clave variantes, "Leche Light sin Lactosa…" y "Leche sin Lactosa…" (Laive, 800 ml) → grupos distintos (sobra "light")', async () => {
      const { a, b } = await agruparPar(
        ctx,
        LAIVE_LIGHT,
        { nombre: 'Leche sin Lactosa UHT LAIVE Bolsa 800ml', marca: LAIVE },
        { config: { [CLAVE_VARIANTES]: OMITIR } },
      );

      esperarGruposDistintos(a, b);
      // `resto_normalizado` es del grupo: en grupos distintos, cada uno guarda el de su producto. La
      // similitud supera 0.6: los separó la regla de palabras y números, no el umbral.
      expect(await similitud(a.resto_normalizado, b.resto_normalizado)).toBeGreaterThan(0.6);
    });

    test('[S5] las mismas palabras en otro orden ("Leche UHT Light Laive Sin Lactosa Bolsa 800ml") → mismo grupo', async () => {
      const { a, b } = await agruparPar(ctx, LAIVE_LIGHT, {
        nombre: 'Leche UHT Light Laive Sin Lactosa Bolsa 800ml',
        marca: LAIVE,
      });

      esperarMismoGrupo(a, b);
    });

    test('[S6] "Filete de Atún Primor 140g" y "Filete Atún Primor 140g" → mismo grupo ("de" es palabra vacía)', async () => {
      const { a, b } = await agruparPar(ctx, ...S6);

      esperarMismoGrupo(a, b);
    });

    test('[S7] lo mismo que S6 sin la clave palabrasVacias → grupos distintos (sobra "de")', async () => {
      const { a, b } = await agruparPar(ctx, ...S6, {
        config: { [CLAVE_PALABRAS_VACIAS]: OMITIR },
      });

      esperarGruposDistintos(a, b);
    });

    test('[S8] "Lechero Krea Cerámica 14cm" y "… 10cm" ("cm" no es unidad) → grupos distintos', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Lechero Krea Cerámica 14cm', marca: 'Krea' },
        { nombre: 'Lechero Krea Cerámica 10cm', marca: 'Krea' },
      );

      esperarGruposDistintos(a, b);
    });

    test('[S9] "Sixpack Leche Gloria Lata 390g" y "Leche Gloria Lata 390g" → grupos distintos; el primero con multiplo 6', async () => {
      const { a, b } = await agruparPar(ctx, SIXPACK, {
        nombre: 'Leche Gloria Lata 390g',
        marca: GLORIA,
      });

      esperarGruposDistintos(a, b);
      expect(a.multiplo).toBe(6);
    });

    test('[S10] "Sixpack Leche Gloria Lata 390g" y "Leche Gloria Lata 390g Pack 6" → mismo grupo, multiplo 6', async () => {
      const { a, b } = await agruparPar(ctx, SIXPACK, {
        nombre: 'Leche Gloria Lata 390g Pack 6',
        marca: GLORIA,
      });

      esperarMismoGrupo(a, b);
      expect([a.multiplo, b.multiplo]).toEqual([6, 6]);
    });

    test('[S11] los productos de S2 con UMBRAL_SIMILITUD = 0 → siguen en grupos distintos', async () => {
      const { a, b } = await agruparPar(ctx, ...S2, { umbral: 0 });

      esperarGruposDistintos(a, b);
    });

    test('[S12] los productos de S6 con UMBRAL_SIMILITUD = 0.9 → grupos distintos (el umbral sigue mandando)', async () => {
      const { a, b } = await agruparPar(ctx, ...S6, { umbral: 0.9 });

      esperarGruposDistintos(a, b);
      // El caso solo tiene sentido si la similitud de los restos está debajo de 0.9 (≈ 0.80).
      expect(await similitud(a.resto_normalizado, b.resto_normalizado)).toBeLessThan(0.9);
    });

    test('[S13] "Tripack … Caja 946ml" y "Sixpack … Caja 946ml" → grupos distintos con multiplo 3 y 6', async () => {
      const { a, b } = await agruparPar(
        ctx,
        { nombre: 'Tripack Leche Entera UHT Gloria Caja 946ml', marca: GLORIA },
        { nombre: 'Sixpack Leche Entera UHT Gloria Caja 946ml', marca: GLORIA },
      );

      esperarGruposDistintos(a, b);
      expect([a.multiplo, b.multiplo]).toEqual([3, 6]);
    });
  });

  test('[V9] "Arroz Superior Paisana Bolsa 5kg" y "Arroz Superior Paisana 5kg" → mismo grupo; la clave de variantes es la del producto que lo creó', async () => {
    const { a, b } = await agruparPar(
      ctx,
      { nombre: 'Arroz Superior Paisana Bolsa 5kg', marca: 'Paisana' },
      { nombre: 'Arroz Superior Paisana 5kg', marca: 'Paisana' },
    );

    esperarMismoGrupo(a, b);
    // El orden de los comercios no está fijado (decisión 27): el que creó el grupo es el de
    // `nombre_display`.
    const esperada = a.nombre_display === a.nombre_original ? 'presentacion=bolsa' : '';
    expect([a.nombre_original, b.nombre_original]).toContain(a.nombre_display);
    expect(a.variantes).toBe(esperada);
  });

  describe('[D5] palabrasVacias existe pero no es una lista de textos no vacíos', () => {
    test.each([
      ['un texto', 'de'],
      ['un objeto', { de: true }],
      ['una lista con un número', ['de', 1]],
      ['una lista con un texto vacío', ['de', '']],
    ])(
      'palabrasVacias es %s → código ≠ 0, log error que nombra "palabrasVacias" y ninguna petición',
      async (_caso, valor) => {
        const escenario = await ctx.preparar({
          comercios: [{ clave: 'wong', catalogo: catalogoDe(prod(...Object.values(S6[0]))) }],
          config: { [CLAVE_PALABRAS_VACIAS]: valor },
        });

        const ejecucion = await escenario.ejecutar();

        expect(ejecucion.codigo).not.toBe(0);
        const nombran = ejecucion.logs.filter(
          (log) => log.level === NIVEL_ERROR && JSON.stringify(log).includes(CLAVE_PALABRAS_VACIAS),
        );
        expect({
          nombran: nombran.length > 0,
          detalle: describirEjecucion(ejecucion),
        }).toMatchObject({ nombran: true });
        for (const web of Object.values(escenario.webs)) expect(web.peticiones).toEqual([]);
      },
    );
  });
});
