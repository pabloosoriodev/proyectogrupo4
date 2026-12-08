'use strict';

/**
 * Contrato DEPLOY-01 (v4), entrega 1, sección E: `infra/samconfig.toml`, entorno `prod`
 * (decisiones 16 y 17). Se compara con `infra/template.yaml` para saber qué parámetros existen.
 */

const fs = require('fs');
const { leerDotEnv } = require('../../helpers/apiLocal');
const {
  ARCHIVOS,
  ENTORNO_SAMCONFIG,
  VALORES_SAMCONFIG,
  OVERRIDES_V4,
  FUERA_DE_OVERRIDES,
  PARAMETRO_PROHIBIDO,
  VARIABLES_CLAVE_PROHIBIDAS,
} = require('../../fixtures/deploy01/contratoDeploy01');
const { leerSamconfig } = require('../../helpers/samconfig');
const { leerPlantilla, motivosDeRechazo } = require('../../helpers/plantillaCfn');

let samconfig;
let parametrosPlantilla;

beforeAll(() => {
  for (const ruta of [ARCHIVOS.samconfig, ARCHIVOS.plantilla]) {
    if (!fs.existsSync(ruta)) throw new Error(`No existe ${ruta}`);
  }
  samconfig = leerSamconfig(ARCHIVOS.samconfig, ENTORNO_SAMCONFIG);
  parametrosPlantilla = leerPlantilla(ARCHIVOS.plantilla).Parameters || {};
});

describe(`[DEPLOY-01 E1] samconfig.toml, entorno ${ENTORNO_SAMCONFIG}`, () => {
  test.each(Object.entries(VALORES_SAMCONFIG))('%s = %p', (clave, valor) => {
    expect(samconfig.parametros[clave]).toStrictEqual(valor);
  });

  test.each(Object.entries(OVERRIDES_V4))(
    'parameter_overrides tiene %s=%s (v4, decisión 16)',
    (nombre, valor) => {
      expect(samconfig.overrides[nombre]).toBe(valor);
    },
  );

  test.each(FUERA_DE_OVERRIDES)(
    '%s queda fuera de parameter_overrides, con un comentario en el archivo que lo nombra (decisión 17)',
    (nombre) => {
      expect(Object.keys(samconfig.overrides)).not.toContain(nombre);
      expect(samconfig.comentarios.filter((comentario) => comentario.includes(nombre))).not.toEqual(
        [],
      );
    },
  );

  test('todos los parámetros de la plantilla que no quedan fuera están en parameter_overrides', () => {
    const faltan = Object.keys(parametrosPlantilla).filter(
      (nombre) => !FUERA_DE_OVERRIDES.includes(nombre) && !(nombre in samconfig.overrides),
    );

    expect(faltan).toEqual([]);
  });

  test('los parámetros con Default van explícitos con ese mismo valor (decisión 16)', () => {
    const distintos = Object.entries(parametrosPlantilla)
      .filter(
        ([nombre, definicion]) => definicion.Default !== undefined && nombre in samconfig.overrides,
      )
      .filter(([nombre, definicion]) => samconfig.overrides[nombre] !== String(definicion.Default))
      .map(([nombre, definicion]) => ({
        nombre,
        Default: String(definicion.Default),
        override: samconfig.overrides[nombre],
      }));

    expect(distintos).toEqual([]);
  });

  test('cada override es un parámetro de la plantilla y su valor lo admite la definición (si no, sam deploy falla)', () => {
    const invalidos = Object.entries(samconfig.overrides)
      .map(([nombre, valor]) => ({
        nombre,
        valor,
        motivos: parametrosPlantilla[nombre]
          ? motivosDeRechazo(parametrosPlantilla[nombre], valor)
          : ['no existe en la plantilla'],
      }))
      .filter(({ motivos }) => motivos.length);

    expect(invalidos).toEqual([]);
  });
});

describe('[DEPLOY-01 E2] samconfig.toml sin secretos', () => {
  const NOMBRE_DE_SECRETO =
    /pass(word|wd)?|secret|token|api[_-]?key|access[_-]?key|credential|clave|contrase/i;

  test('ninguna clave ni override tiene nombre de contraseña, clave o token', () => {
    const claves = [
      ...Object.values(samconfig.toml).flatMap((entorno) =>
        Object.values(entorno || {}).flatMap((comando) =>
          Object.keys((comando && comando.parameters) || {}),
        ),
      ),
      ...Object.keys(samconfig.overrides),
    ];

    expect(claves.filter((clave) => NOMBRE_DE_SECRETO.test(clave))).toEqual([]);
    expect(claves).not.toContain(PARAMETRO_PROHIBIDO);
  });

  test('no hay claves de acceso de AWS escritas', () => {
    expect(samconfig.texto).not.toMatch(/\b(AKIA|ASIA)[0-9A-Z]{16}\b/);
    expect(samconfig.texto).not.toMatch(/aws_secret_access_key|aws_session_token/i);
  });

  test('no aparece ninguna de las contraseñas locales de .env', () => {
    const entorno = { ...leerDotEnv(), ...process.env };
    const claves = VARIABLES_CLAVE_PROHIBIDAS.map((variable) => entorno[variable]).filter(
      (valor) => valor && valor.length >= 4,
    );

    // Si falla, no se imprime la contraseña: solo cuántas aparecen.
    expect(claves.filter((clave) => samconfig.texto.includes(clave)).length).toBe(0);
  });
});
