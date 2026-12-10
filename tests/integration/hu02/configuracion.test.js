'use strict';

/**
 * Contrato HU-02, comportamientos U (umbral configurable), M (marca que la web no entrega) y D
 * (diccionarios). U2, U3 y D4 se verifican por revisión: ver `informes/TESTER-HU-02.md`.
 *
 * Los casos de configuración inválida (U4, M6, D3) no necesitan la migración: el comando debe
 * terminar antes de pedir ninguna web.
 */

const { NIVEL_ERROR } = require('../../fixtures/hu01/contratoHu01');
const {
  VARIABLE_UMBRAL,
  CLAVE_MARCAS,
  CLAVE_GENERICOS,
  CLAVE_VARIANTES,
} = require('../../fixtures/hu02/contratoHu02');
const { describirEjecucion } = require('../../helpers/scrapeLocal');
const {
  OMITIR,
  SLUG_A,
  prod,
  catalogoDe,
  exigirBaseHu02,
  contextoDeSuite,
  ejecutarBien,
  agruparPar,
  esperarMismoGrupo,
  esperarGruposDistintos,
} = require('../../helpers/escenarioHu02');
const {
  partirDeBaseLimpiaHu02,
  publicacionesConGrupo,
  similitud,
} = require('../../helpers/baseHu02');

jest.setTimeout(180000);

const COCA = 'Coca Cola';

/** Código ≠ 0, un log `error` que nombra `nombre` y ninguna petición a las webs. */
function esperarErrorQueNombra(ejecucion, escenario, nombre) {
  expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).not.toMatchObject({
    codigo: 0,
  });
  const nombran = ejecucion.logs
    .filter((log) => log.level === NIVEL_ERROR)
    .filter((log) => JSON.stringify(log).includes(nombre));
  expect({
    hayErrorQueLoNombra: nombran.length > 0,
    detalle: describirEjecucion(ejecucion),
  }).toMatchObject({ hayErrorQueLoNombra: true });
  for (const web of Object.values(escenario.webs)) expect(web.peticiones).toEqual([]);
}

describe('[HU-02] configuración', () => {
  const ctx = contextoDeSuite();

  afterEach(ctx.cerrarTodo);

  describe('[U4] UMBRAL_SIMILITUD falta o es inválido: código ≠ 0, log error que la nombra y ninguna petición a las webs', () => {
    async function ejecutarConUmbral(opciones) {
      const escenario = await ctx.preparar({
        comercios: [
          { clave: 'wong', catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA)) },
          { clave: 'metro', catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA)) },
        ],
      });
      return { escenario, ejecucion: await escenario.ejecutar(opciones) };
    }

    test('sin definir', async () => {
      const { escenario, ejecucion } = await ejecutarConUmbral({ quitar: [VARIABLE_UMBRAL] });
      esperarErrorQueNombra(ejecucion, escenario, VARIABLE_UMBRAL);
    });

    test.each([
      ['vacía (cuenta como que falta)', ''],
      ['solo espacios', '   '],
      ['no es un número', 'alto'],
      ['negativa', '-0.1'],
      ['mayor que 1', '1.5'],
    ])('%s', async (_caso, valor) => {
      const { escenario, ejecucion } = await ejecutarConUmbral({
        entorno: { [VARIABLE_UMBRAL]: valor },
      });
      esperarErrorQueNombra(ejecucion, escenario, VARIABLE_UMBRAL);
    });
  });

  describe('[M6] marcas existe pero no es una lista de textos no vacíos', () => {
    test.each([
      ['un texto', 'Coca Cola'],
      ['un objeto', { marca: 'Coca Cola' }],
      ['una lista con un número', ['Coca Cola', 5]],
      ['una lista con un texto vacío', ['Coca Cola', '']],
    ])(
      'marcas es %s → código ≠ 0, log error que nombra "marcas" y ninguna petición',
      async (_caso, valor) => {
        const escenario = await ctx.preparar({
          comercios: [{ clave: 'wong', catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA)) }],
          config: { [CLAVE_MARCAS]: valor },
        });

        esperarErrorQueNombra(await escenario.ejecutar(), escenario, CLAVE_MARCAS);
      },
    );
  });

  describe('[D3] diccionario inválido: código ≠ 0, log error que nombra la clave y ninguna petición', () => {
    test.each([
      ['un texto', 'gaseosa'],
      ['una lista con un número', ['gaseosa', 1]],
      ['una lista con un texto vacío', ['gaseosa', '']],
      ['un objeto', { gaseosa: true }],
    ])('terminosGenericos es %s', async (_caso, valor) => {
      const escenario = await ctx.preparar({
        comercios: [{ clave: 'wong', catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA)) }],
        config: { [CLAVE_GENERICOS]: valor },
      });

      esperarErrorQueNombra(await escenario.ejecutar(), escenario, CLAVE_GENERICOS);
    });

    test.each([
      ['una lista', ['zero']],
      ['un texto', 'zero'],
      ['una dimensión que es un texto', { azucar: 'zero' }],
      ['una dimensión con valores que no son listas', { azucar: ['zero', 'light'] }],
      ['un valor sin sinónimos', { azucar: [[]] }],
      ['un sinónimo que no es texto', { azucar: [['zero', 3]] }],
      ['un sinónimo vacío', { azucar: [['zero', '']] }],
    ])('variantes es %s', async (_caso, valor) => {
      const escenario = await ctx.preparar({
        comercios: [{ clave: 'wong', catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA)) }],
        config: { [CLAVE_VARIANTES]: valor },
      });

      esperarErrorQueNombra(await escenario.ejecutar(), escenario, CLAVE_VARIANTES);
    });
  });

  describe('con base de datos', () => {
    beforeAll(exigirBaseHu02);
    beforeEach(partirDeBaseLimpiaHu02);

    // v5 (U1 ajustado): el par debe tener las mismas palabras y números (sección S). Se usa el
    // de S6; el par de la v4 ("extra grande" contra "extra fino") ya no se agrupa con ningún umbral.
    describe('[U1] el umbral decide', () => {
      const A = { nombre: 'Filete de Atún Primor 140g', marca: 'Primor' };
      const B = { nombre: 'Filete Atún Primor 140g', marca: 'Primor' };

      test('con el umbral por debajo de la similitud se agrupan; por encima quedan en grupos distintos, sin tocar código', async () => {
        const valor = await similitud('filete de atun', 'filete atun');
        // Similitud intermedia: ni cerca de 0 ni de 1, para que el margen de ±0.05 sea válido.
        expect(valor).toBeGreaterThan(0.2);
        expect(valor).toBeLessThan(0.9);

        const debajo = await agruparPar(ctx, A, B, { umbral: (valor - 0.05).toFixed(3) });
        esperarMismoGrupo(debajo.a, debajo.b);

        await partirDeBaseLimpiaHu02();
        await ctx.cerrarTodo();

        const encima = await agruparPar(ctx, A, B, { umbral: (valor + 0.05).toFixed(3) });
        esperarGruposDistintos(encima.a, encima.b);
        // `resto_normalizado` es del grupo: en grupos distintos, cada uno guarda el de su producto. El
        // margen vale si su similitud queda entre los dos umbrales.
        const real = await similitud(encima.a.resto_normalizado, encima.b.resto_normalizado);
        expect(real).toBeGreaterThan(valor - 0.05);
        expect(real).toBeLessThan(valor + 0.05);
      });

      test('el umbral es estricto: con restos idénticos (similitud 1) y UMBRAL_SIMILITUD = 1 no se agrupan ("supera" es estrictamente mayor)', async () => {
        const { a, b } = await agruparPar(
          ctx,
          { nombre: 'Arroz Costeño Extra 1 kg', marca: 'Costeño' },
          { nombre: 'Arroz Extra Costeño 1 kg', marca: 'Costeño' },
          { umbral: 1 },
        );

        esperarGruposDistintos(a, b);
      });

      test('UMBRAL_SIMILITUD = 0 y = 1 son valores válidos (decisión 5: entre 0 y 1, inclusive)', async () => {
        for (const umbral of [0, 1]) {
          const escenario = await ctx.preparar({
            comercios: [{ clave: 'wong', catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA)) }],
            umbral,
          });
          await ejecutarBien(escenario);
        }
      });
    });

    describe('[M] marca que la web no entrega', () => {
      async function guardarUno(nombre, marca, config) {
        const escenario = await ctx.preparar({
          comercios: [{ clave: 'wong', catalogo: catalogoDe(prod(nombre, marca)) }],
          config,
        });
        await ejecutarBien(escenario);
        const [fila] = await publicacionesConGrupo(SLUG_A);
        return fila;
      }

      test('[M1] brand vacío y "Gloria" en la lista y en el nombre → marca_normalizada "gloria"', async () => {
        const fila = await guardarUno('Leche Gloria Entera 1 L', '');

        expect(fila.marca_normalizada).toBe('gloria');
      });

      test('[M2] brand vacío y ninguna marca de la lista aparece en el nombre → marca nula', async () => {
        const fila = await guardarUno('Leche Laive Entera 1 L', '');

        expect(fila.marca_normalizada).toBeNull();
      });

      test('[M2] brand vacío y la clave marcas no está configurada → marca nula (y el comando funciona)', async () => {
        const fila = await guardarUno('Leche Gloria Entera 1 L', '', { [CLAVE_MARCAS]: OMITIR });

        expect(fila.marca_normalizada).toBeNull();
      });

      test('[M3] la marca de la web gana: brand "Costeño" y el nombre contiene otra marca de la lista → "costeno"', async () => {
        const fila = await guardarUno('Arroz Gloria 1 kg', 'Costeño');

        expect(fila.marca_normalizada).toBe('costeno');
      });

      test('[M4] dos marcas de la lista aparecen en el nombre → gana la de texto más largo', async () => {
        const fila = await guardarUno('Gaseosa Coca Cola 1 L', '', {
          [CLAVE_MARCAS]: ['Coca', 'Coca Cola'],
        });

        expect(fila.marca_normalizada).toBe('coca cola');
      });

      test('[M5] la marca "Ace" no coincide con "aceite": se compara por palabras completas', async () => {
        const fila = await guardarUno('Aceite Primor 1 L', '', { [CLAVE_MARCAS]: ['Ace'] });

        expect(fila.marca_normalizada).toBeNull();
      });
    });

    describe('[D] diccionarios de términos genéricos y variantes', () => {
      test('[D1] "gaseosa" en terminosGenericos → "Gaseosa Coca-Cola 1,5 L" tiene resto_normalizado vacío', async () => {
        const escenario = await ctx.preparar({
          comercios: [
            { clave: 'wong', catalogo: catalogoDe(prod('Gaseosa Coca-Cola 1,5 L', 'Coca-Cola')) },
          ],
        });
        await ejecutarBien(escenario);

        const [fila] = await publicacionesConGrupo(SLUG_A);
        expect(fila.resto_normalizado).toBe('');
      });

      test('[D2] sin terminosGenericos ni variantes funciona, pero G1 deja de agrupar (el resto "gaseosa" no queda vacío)', async () => {
        const { a, b } = await agruparPar(
          ctx,
          { nombre: 'Coca Cola 1.5L', marca: COCA },
          { nombre: 'Gaseosa Coca-Cola 1,5 L', marca: 'Coca-Cola' },
          { config: { [CLAVE_GENERICOS]: OMITIR, [CLAVE_VARIANTES]: OMITIR } },
        );

        esperarGruposDistintos(a, b);
        expect(b.resto_normalizado).toBe('gaseosa');
      });

      test('[D2] sin variantes no se reconocen: "Coca Cola Zero 1.5L" queda con variantes vacías', async () => {
        const escenario = await ctx.preparar({
          comercios: [{ clave: 'wong', catalogo: catalogoDe(prod('Coca Cola Zero 1.5L', COCA)) }],
          config: { [CLAVE_VARIANTES]: OMITIR },
        });
        await ejecutarBien(escenario);

        const [fila] = await publicacionesConGrupo(SLUG_A);
        expect(fila.variantes).toBe('');
      });
    });
  });
});
