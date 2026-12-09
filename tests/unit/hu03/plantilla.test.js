'use strict';

/**
 * Contrato HU-03 v3, secciones K (plantilla) y H4 (parámetros en AWS), por lectura de
 * `infra/template.yaml`. K4 (`sam validate`) corre solo si SAM CLI está en el `PATH`. G2 y H5 (solo
 * lectura y sin valores fijos en el código) van por revisión: ver `informes/TESTER-HU-03.md`.
 */

const path = require('path');
const { spawnSync } = require('child_process');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const {
  RUTA_PRODUCTOS,
  RUTA_CATEGORIAS,
  PARAMETROS_SSM,
  PARAMETRO_CONCURRENCIA,
  CONCURRENCIA_INICIAL,
} = require('../../fixtures/hu03/contratoHu03');
const { CONCURRENCIA } = require('../../fixtures/deploy01/contratoDeploy01');
const {
  RUTA_PLANTILLA,
  NO_VALUE,
  cargarPlantilla,
  funciones,
  entornoDe,
  funcionConConcurrenciaDe,
  comoTexto,
  evaluar,
} = require('../../helpers/plantillaSam');
const { rutasSsmLegibles, coincideConPatron } = require('../../helpers/politicasSam');

const plantilla = cargarPlantilla();

/** `[id, recurso]` de la función que atiende `GET <ruta>` (por su evento de HTTP API). */
function funcionDeRuta(ruta) {
  return funciones(plantilla).find(([, recurso]) =>
    Object.values(recurso.Properties?.Events || {}).some(
      (evento) =>
        ['HttpApi', 'Api'].includes(evento.Type) &&
        evento.Properties?.Path === ruta &&
        String(evento.Properties?.Method).toUpperCase() === 'GET',
    ),
  );
}

const eventoDe = (recurso, ruta) =>
  Object.values(recurso.Properties.Events).find((evento) => evento.Properties?.Path === ruta);

describe('[HU-03 K] plantilla', () => {
  test('[K1] GET /v1/productos y GET /v1/categorias están en la misma HTTP API que /v1/health', () => {
    const salud = funcionDeRuta('/v1/health');
    const productos = funcionDeRuta(RUTA_PRODUCTOS);
    const categorias = funcionDeRuta(RUTA_CATEGORIAS);

    expect(salud).toBeDefined();
    expect(productos).toBeDefined();
    expect(categorias).toBeDefined();
    const apiDe = (funcion, ruta) => eventoDe(funcion[1], ruta).Properties.ApiId;
    const apiDeSalud = apiDe(salud, '/v1/health');
    expect(apiDe(productos, RUTA_PRODUCTOS)).toEqual(apiDeSalud);
    expect(apiDe(categorias, RUTA_CATEGORIAS)).toEqual(apiDeSalud);
  });

  test('[K1] las dos rutas las atiende la misma función (decisión 11)', () => {
    expect(funcionDeRuta(RUTA_PRODUCTOS)[0]).toBe(funcionDeRuta(RUTA_CATEGORIAS)[0]);
  });

  test('[K2] la función recibe DB_CREDENTIALS_PARAMETER = /comparador/${Entorno}/db/api y no puede leer las credenciales del scraper', () => {
    const [, recurso] = funcionDeRuta(RUTA_PRODUCTOS);

    expect(comoTexto(entornoDe(recurso, plantilla).DB_CREDENTIALS_PARAMETER)).toBe(
      PARAMETROS_SSM.credencialesApi,
    );
    const legibles = rutasSsmLegibles(recurso, plantilla);
    expect(legibles).toContain(PARAMETROS_SSM.credencialesApi);
    expect(
      legibles.filter((patron) => coincideConPatron(patron, PARAMETROS_SSM.credencialesScraper)),
    ).toEqual([]);
  });

  describe('[K3] concurrencia reservada: ProductosReservedConcurrency', () => {
    test('valor inicial 10, aplicado a ReservedConcurrentExecutions de la función de productos', () => {
      const funcion = funcionConConcurrenciaDe(PARAMETRO_CONCURRENCIA, plantilla);

      expect(Number(plantilla.Parameters?.[PARAMETRO_CONCURRENCIA]?.Default)).toBe(
        CONCURRENCIA_INICIAL,
      );
      expect(funcion).toBeDefined();
      expect(funcion[0]).toBe(funcionDeRuta(RUTA_PRODUCTOS)[0]);
    });

    test('0 = sin reserva (AWS::NoValue); otro valor sí la aplica', () => {
      const [, recurso] = funcionConConcurrenciaDe(PARAMETRO_CONCURRENCIA, plantilla);
      const propiedad = recurso.Properties.ReservedConcurrentExecutions;

      expect(evaluar(propiedad, { plantilla, parametros: { [PARAMETRO_CONCURRENCIA]: 0 } })).toBe(
        NO_VALUE,
      );
      expect(evaluar(propiedad, { plantilla, parametros: { [PARAMETRO_CONCURRENCIA]: 7 } })).toBe(
        7,
      );
    });

    test('es una función distinta de salud, scraper y orquestador (cada una conserva su concurrencia)', () => {
      const idProductos = funcionConConcurrenciaDe(PARAMETRO_CONCURRENCIA, plantilla)[0];

      for (const { parametro } of Object.values(CONCURRENCIA)) {
        expect(funcionConConcurrenciaDe(parametro, plantilla)[0]).not.toBe(idProductos);
      }
    });
  });

  test('[H4] la función puede leer solo UMBRAL_BUSQUEDA, RESULTADOS_POR_PAGINA y su credencial, y la plantilla los nombra por entorno', () => {
    const [, recurso] = funcionDeRuta(RUTA_PRODUCTOS);

    const legibles = rutasSsmLegibles(recurso, plantilla);

    // HU-04 agrega `/comparador/${Entorno}/HORAS_PRECIO_VIGENTE` a la misma función.
    const permitidos = [
      PARAMETROS_SSM.umbral,
      PARAMETROS_SSM.porPagina,
      PARAMETROS_SSM.credencialesApi,
      '/comparador/${Entorno}/HORAS_PRECIO_VIGENTE',
    ];
    const unicos = [...new Set(legibles)];
    expect(unicos).toEqual(
      expect.arrayContaining([
        PARAMETROS_SSM.umbral,
        PARAMETROS_SSM.porPagina,
        PARAMETROS_SSM.credencialesApi,
      ]),
    );
    expect(unicos.filter((ruta) => !permitidos.includes(ruta))).toEqual([]);
    const variables = Object.values(entornoDe(recurso, plantilla)).map(comoTexto);
    expect(variables).toContain(PARAMETROS_SSM.umbral);
    expect(variables).toContain(PARAMETROS_SSM.porPagina);
  });

  test('[H4] las funciones de scraping no ganan acceso a los parámetros de la búsqueda', () => {
    for (const [, recurso] of funciones(plantilla)) {
      if (recurso === funcionDeRuta(RUTA_PRODUCTOS)[1]) continue;
      const legibles = rutasSsmLegibles(recurso, plantilla).filter((patron) =>
        [PARAMETROS_SSM.umbral, PARAMETROS_SSM.porPagina].some((parametro) =>
          coincideConPatron(patron, parametro),
        ),
      );
      expect(legibles).toEqual([]);
    }
  });

  const hayEnPath =
    spawnSync('sam', ['--version'], { shell: process.platform === 'win32' }).status === 0;
  (hayEnPath ? test : test.skip)(
    '[K4] sam validate --lint --template-file infra/template.yaml termina con código 0',
    () => {
      const resultado = spawnSync(
        'sam',
        ['validate', '--lint', '--template-file', path.relative(RAIZ_REPO, RUTA_PLANTILLA)],
        { cwd: RAIZ_REPO, shell: process.platform === 'win32', encoding: 'utf8', timeout: 120000 },
      );

      expect({
        codigo: resultado.status,
        salida: `${resultado.stdout}${resultado.stderr}`,
      }).toMatchObject({
        codigo: 0,
      });
    },
  );
});
