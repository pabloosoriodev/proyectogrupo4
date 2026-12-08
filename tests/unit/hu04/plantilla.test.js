'use strict';

/**
 * Contrato HU-04 v2, sección H (plantilla) y E3 (parámetro en AWS), por lectura de
 * `infra/template.yaml`. H3 (`sam validate`) corre solo si SAM CLI está en el `PATH`. D2 y E4
 * (solo `SELECT` y sin valores fijos en el código) van por revisión: ver `informes/TESTER-HU-04.md`.
 */

const path = require('path');
const { spawnSync } = require('child_process');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const { PARAMETROS_SSM, RUTA_PRODUCTOS } = require('../../fixtures/hu03/contratoHu03');
const { PARAMETRO_HORAS } = require('../../fixtures/hu04/contratoHu04');
const {
  RUTA_PLANTILLA,
  cargarPlantilla,
  funciones,
  entornoDe,
  comoTexto,
} = require('../../helpers/plantillaSam');
const { rutasSsmLegibles, coincideConPatron } = require('../../helpers/politicasSam');

const plantilla = cargarPlantilla();

/** `[id, recurso]` de la función que atiende un evento `GET <ruta>`. */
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

const RUTA_PRECIOS = '/v1/productos/{id}/precios';

describe('[HU-04 H] plantilla', () => {
  test('[H1] GET /v1/productos/{id}/precios está en la misma HTTP API, atendida por la función del catálogo', () => {
    const precios = funcionDeRuta(RUTA_PRECIOS);
    const productos = funcionDeRuta(RUTA_PRODUCTOS);
    const salud = funcionDeRuta('/v1/health');

    expect(precios).toBeDefined();
    expect(precios[0]).toBe(productos[0]);
    const apiDe = (funcion, ruta) =>
      Object.values(funcion[1].Properties.Events).find((evento) => evento.Properties?.Path === ruta)
        .Properties.ApiId;
    expect(apiDe(precios, RUTA_PRECIOS)).toEqual(apiDe(salud, '/v1/health'));
  });

  test('[H2] la función sigue usando /comparador/${Entorno}/db/api y no puede leer las credenciales del scraper', () => {
    const [, recurso] = funcionDeRuta(RUTA_PRECIOS);

    expect(comoTexto(entornoDe(recurso, plantilla).DB_CREDENTIALS_PARAMETER)).toBe(
      PARAMETROS_SSM.credencialesApi,
    );
    const legibles = rutasSsmLegibles(recurso, plantilla);
    expect(legibles).toContain(PARAMETROS_SSM.credencialesApi);
    expect(
      legibles.filter((patron) => coincideConPatron(patron, PARAMETROS_SSM.credencialesScraper)),
    ).toEqual([]);
  });

  test('[E3] la función puede leer /comparador/${Entorno}/HORAS_PRECIO_VIGENTE y la plantilla lo nombra por entorno', () => {
    const [, recurso] = funcionDeRuta(RUTA_PRECIOS);

    expect(rutasSsmLegibles(recurso, plantilla)).toContain(PARAMETRO_HORAS);
    expect(Object.values(entornoDe(recurso, plantilla)).map(comoTexto)).toContain(PARAMETRO_HORAS);
  });

  test('[E3] ninguna otra función puede leer el parámetro de horas', () => {
    const [idCatalogo] = funcionDeRuta(RUTA_PRECIOS);

    for (const [id, recurso] of funciones(plantilla)) {
      if (id === idCatalogo) continue;
      const legibles = rutasSsmLegibles(recurso, plantilla).filter((patron) =>
        coincideConPatron(patron, PARAMETRO_HORAS),
      );
      expect({ funcion: id, legibles }).toEqual({ funcion: id, legibles: [] });
    }
  });

  const hayEnPath =
    spawnSync('sam', ['--version'], { shell: process.platform === 'win32' }).status === 0;
  (hayEnPath ? test : test.skip)(
    '[H3] sam validate --lint --template-file infra/template.yaml termina con código 0',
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
