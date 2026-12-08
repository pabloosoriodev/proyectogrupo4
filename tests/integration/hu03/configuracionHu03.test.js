'use strict';

/**
 * Contrato HU-03 v3, comportamientos H (configuración) y B7 (tolerancia a errores). Cada caso
 * arranca la API con su propia configuración: nada sale del `.env` del usuario.
 */

const { RUTA_PRODUCTOS, VARIABLES } = require('../../fixtures/hu03/contratoHu03');
const { NIVEL_ERROR } = require('../../fixtures/hu01/contratoHu01');
const { iniciarApiHu03, pedir, arrancarYEsperarSalida } = require('../../helpers/apiHu03');
const { exigirBaseHu03, limpiarHu03, sembrar, similitudes } = require('../../helpers/baseHu03');

jest.setTimeout(240000);

const wong = (regular) => [{ comercio: 'wong', regular }];
const nombres = (respuesta) => respuesta.cuerpo.productos.map((producto) => producto.nombre);

describe('[HU-03 H] configuración', () => {
  beforeAll(exigirBaseHu03);
  afterEach(limpiarHu03);

  describe('[B7, H1] tolerancia a errores: el umbral decide sin tocar código', () => {
    const TERMINO = 'aroz';
    const NOMBRE = 'Arroz';

    test('con UMBRAL_BUSQUEDA por debajo de la similitud el grupo aparece; por encima, no (y con 0.3 aparece)', async () => {
      await limpiarHu03();
      await sembrar({ grupos: [{ nombre: NOMBRE, publicaciones: wong(4) }] });
      const { similarity, word_similarity: palabra } = await similitudes(TERMINO, NOMBRE);
      const minimo = Math.min(similarity, palabra);
      const maximo = Math.max(similarity, palabra);
      // Similitud intermedia (se calcula con pg_trgm real): hay margen por los dos lados.
      expect(minimo).toBeGreaterThan(0.3);
      expect(maximo).toBeLessThan(0.95);
      const bajo = (minimo - 0.03).toFixed(3);
      const alto = (maximo + 0.03).toFixed(3);

      const resultados = {};
      for (const [clave, umbral] of [
        ['inicial', '0.3'],
        ['bajo', bajo],
        ['alto', alto],
      ]) {
        const api = await iniciarApiHu03({ umbral });
        try {
          resultados[clave] = nombres(await pedir(`${RUTA_PRODUCTOS}?q=${TERMINO}`));
        } finally {
          await api.detener();
        }
      }

      expect(resultados.inicial).toContain(NOMBRE);
      expect(resultados.bajo).toContain(NOMBRE);
      expect(resultados.alto).not.toContain(NOMBRE);
    });
  });

  test('[H2] RESULTADOS_POR_PAGINA = 5 → máximo 5 por página y porPagina 5', async () => {
    await limpiarHu03();
    await sembrar({
      grupos: Array.from({ length: 12 }, (_, i) => ({
        nombre: `Zpagina ${String(i + 1).padStart(2, '0')}`,
        publicaciones: wong(10 + i),
      })),
    });
    const api = await iniciarApiHu03({ porPagina: '5' });
    try {
      const primera = await pedir(`${RUTA_PRODUCTOS}?q=zpagina`);
      const tercera = await pedir(`${RUTA_PRODUCTOS}?q=zpagina&page=3`);

      expect(primera.cuerpo).toMatchObject({ porPagina: 5, total: 12 });
      expect(primera.cuerpo.productos).toHaveLength(5);
      expect(tercera.cuerpo.productos).toHaveLength(2);
    } finally {
      await api.detener();
    }
  });

  describe('[H3] falta, está vacía o no es válida: la API no arranca y el log error nombra la variable', () => {
    const invalidas = [
      [VARIABLES.umbral, 'sin definir', { quitar: [VARIABLES.umbral] }],
      [VARIABLES.umbral, 'vacía (cuenta como que falta)', { entorno: { [VARIABLES.umbral]: '' } }],
      [VARIABLES.umbral, 'no es un número', { entorno: { [VARIABLES.umbral]: 'alto' } }],
      [VARIABLES.umbral, 'negativa', { entorno: { [VARIABLES.umbral]: '-0.1' } }],
      [VARIABLES.umbral, 'mayor que 1', { entorno: { [VARIABLES.umbral]: '1.5' } }],
      [VARIABLES.porPagina, 'sin definir', { quitar: [VARIABLES.porPagina] }],
      [
        VARIABLES.porPagina,
        'vacía (cuenta como que falta)',
        { entorno: { [VARIABLES.porPagina]: '' } },
      ],
      [VARIABLES.porPagina, 'no es un número', { entorno: { [VARIABLES.porPagina]: 'veinte' } }],
      [VARIABLES.porPagina, 'es 0', { entorno: { [VARIABLES.porPagina]: '0' } }],
      [VARIABLES.porPagina, 'es negativa', { entorno: { [VARIABLES.porPagina]: '-3' } }],
      [VARIABLES.porPagina, 'no es entera', { entorno: { [VARIABLES.porPagina]: '2.5' } }],
    ];

    test.each(invalidas)('%s %s', async (variable, _caso, opciones) => {
      const resultado = await arrancarYEsperarSalida({ ...opciones, esperaMs: 25000 });

      expect(resultado.termino).toBe(true);
      expect(resultado.codigo).not.toBe(0);
      const errores = resultado.logs.filter(
        (log) => log.level === NIVEL_ERROR && JSON.stringify(log).includes(variable),
      );
      expect({
        nombraLaVariable: errores.length > 0,
        salida: resultado.lineas.join('\n'),
      }).toMatchObject({
        nombraLaVariable: true,
      });
    });
  });
});
