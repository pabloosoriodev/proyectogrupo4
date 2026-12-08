'use strict';

/**
 * Contrato DEPLOY-01 v3, sección E: `infra/samconfig.toml` con los valores de despliegue de `dev` y
 * `prod`, sin secretos. No llama a AWS.
 *
 * `HabilitarWeb` y `DbDeletionProtection` (E1) son parámetros de la entrega 2 (D11 y D12): solo se
 * verifican si ya están en el archivo.
 */

const fs = require('fs');
const path = require('path');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const { ENTORNOS, CAPACIDADES } = require('../../fixtures/deploy01/contratoDeploy01');
const { cargarPlantilla } = require('../../helpers/plantillaSam');
const { interpretarToml, parametrosDe } = require('../../helpers/tomlMinimo');

const RUTA_SAMCONFIG = path.join(RAIZ_REPO, 'infra', 'samconfig.toml');
const texto = fs.readFileSync(RUTA_SAMCONFIG, 'utf8');
const configuracion = interpretarToml(texto);

function parametrosDeDespliegue(entorno) {
  return configuracion[entorno]?.deploy?.parameters;
}

describe('[DEPLOY-01 E1] samconfig.toml', () => {
  test('tiene exactamente dos entornos: dev y prod', () => {
    const entornos = Object.keys(configuracion).filter(
      (clave) => typeof configuracion[clave] === 'object',
    );

    expect(entornos.sort()).toEqual(['dev', 'prod']);
  });

  test.each(Object.entries(ENTORNOS))(
    '%s: stack_name y region del contrato, confirm_changeset, capabilities y resolve_s3',
    (entorno, { stack, region }) => {
      const valores = parametrosDeDespliegue(entorno);

      expect(valores).toBeDefined();
      expect(valores).toMatchObject({
        stack_name: stack,
        region,
        confirm_changeset: true,
        capabilities: CAPACIDADES,
        resolve_s3: true,
      });
    },
  );

  describe('parameter_overrides', () => {
    const plantilla = cargarPlantilla();
    const parametrosPlantilla = plantilla.Parameters || {};
    const porEntorno = (entorno) =>
      parametrosDe(parametrosDeDespliegue(entorno).parameter_overrides);

    test.each(Object.keys(ENTORNOS))('%s: Entorno es el nombre del entorno', (entorno) => {
      expect(porEntorno(entorno).Entorno).toBe(entorno);
    });

    test.each(Object.keys(ENTORNOS))(
      '%s: solo parámetros que existen en la plantilla y todos los que no tienen valor por defecto',
      (entorno) => {
        const nombres = Object.keys(porEntorno(entorno));

        expect(nombres.filter((nombre) => !(nombre in parametrosPlantilla))).toEqual([]);
        const obligatorios = Object.entries(parametrosPlantilla)
          .filter(([, definicion]) => definicion.Default === undefined)
          .map(([nombre]) => nombre);
        expect(obligatorios.filter((nombre) => !nombres.includes(nombre))).toEqual([]);
      },
    );

    test('dev y prod definen los mismos parámetros', () => {
      expect(Object.keys(porEntorno('dev')).sort()).toEqual(Object.keys(porEntorno('prod')).sort());
    });

    test('HabilitarWeb y DbDeletionProtection, si ya están, valen false en dev y true en prod (D11, D12)', () => {
      const dev = porEntorno('dev');
      const prod = porEntorno('prod');
      for (const nombre of ['HabilitarWeb', 'DbDeletionProtection']) {
        if (!(nombre in dev) && !(nombre in prod)) continue;
        expect({ nombre, dev: dev[nombre], prod: prod[nombre] }).toEqual({
          nombre,
          dev: 'false',
          prod: 'true',
        });
      }
    });
  });
});

describe('[DEPLOY-01 E2] sin secretos', () => {
  test('ninguna contraseña, clave ni token en infra/samconfig.toml', () => {
    const sospechosas = texto
      .split(/\r?\n/)
      .map((linea, indice) => ({ linea: indice + 1, texto: linea }))
      .filter(({ texto: linea }) =>
        /\b(pass(word|wd)?|pwd|secret|token)\b|api[_-]?key|access[_-]?key|private[_-]?key|AKIA[0-9A-Z]{12,}|BEGIN [A-Z ]*PRIVATE KEY/i.test(
          linea,
        ),
      );

    expect(sospechosas).toEqual([]);
  });
});
