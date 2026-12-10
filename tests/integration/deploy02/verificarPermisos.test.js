'use strict';

/**
 * Contrato DEPLOY-02 v2, sección C (SEC-06, decisión 5): `npm run db:check -- --permisos`, contra una
 * base temporal que dejó `db/setup-aws.sql`. El contrato fija el código de salida y qué nombra el
 * mensaje en la desviación; el formato del resto de la salida no está fijado y no se verifica.
 */

const { USUARIOS } = require('../../fixtures/deploy02/contratoDeploy02');
const { crearEntorno } = require('../../helpers/baseDeploy02');
const { describirEjecucion } = require('../../helpers/scrapeLocal');

jest.setTimeout(300000);

const entorno = crearEntorno('comparador_deploy02_c');

describe('[DEPLOY-02 C] verificación de permisos (db:check --permisos)', () => {
  beforeAll(async () => {
    entorno.antes();
    await entorno.prepararCompleto();
  });
  afterAll(entorno.despues);

  test('[C1] contra una base bien configurada termina con código 0 (pgmigrations, sin permisos para API y scraper, no cuenta como desviación)', async () => {
    const ejecucion = await entorno.verificarPermisos();

    expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).toMatchObject({
      codigo: 0,
    });
  });

  describe('[C2] detecta desviaciones', () => {
    // [descripción, SQL que desvía, SQL que repara, usuario, tabla, permiso que debe nombrar]
    test.each([
      [
        'INSERT de más a comparador_api en publicacion (caso C2 del contrato)',
        `GRANT INSERT ON publicacion TO ${USUARIOS.api}`,
        `REVOKE INSERT ON publicacion FROM ${USUARIOS.api}`,
        USUARIOS.api,
        'publicacion',
        'INSERT',
      ],
      [
        'DELETE de más a comparador_scraper en publicacion (B2)',
        `GRANT DELETE ON publicacion TO ${USUARIOS.scraper}`,
        `REVOKE DELETE ON publicacion FROM ${USUARIOS.scraper}`,
        USUARIOS.scraper,
        'publicacion',
        'DELETE',
      ],
      [
        'SELECT que falta a comparador_api en comercio (B1)',
        `REVOKE SELECT ON comercio FROM ${USUARIOS.api}`,
        `GRANT SELECT ON comercio TO ${USUARIOS.api}`,
        USUARIOS.api,
        'comercio',
        'SELECT',
      ],
    ])(
      '%s → código distinto de 0 y el mensaje nombra usuario, tabla y permiso',
      async (_descripcion, desvia, repara, usuario, tabla, permiso) => {
        entorno.admin(desvia);
        try {
          const ejecucion = await entorno.verificarPermisos();
          const salida = ejecucion.lineas.join('\n');

          expect({
            codigo: ejecucion.codigo,
            detalle: describirEjecucion(ejecucion),
          }).not.toMatchObject({
            codigo: 0,
          });
          expect(salida).toContain(usuario);
          expect(salida).toContain(tabla);
          expect(salida.toUpperCase()).toContain(permiso);
        } finally {
          entorno.admin(repara);
        }
      },
    );

    test('tras reparar la desviación la verificación vuelve a dar 0', async () => {
      const ejecucion = await entorno.verificarPermisos();

      expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).toMatchObject({
        codigo: 0,
      });
    });
  });
});
