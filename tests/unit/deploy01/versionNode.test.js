'use strict';

/**
 * Contrato DEPLOY-01 (v5), entrega 1, sección F: versión de Node (F1 y F2). La v5 quitó F3
 * (decisión 18).
 */

const fs = require('fs');
const { ARCHIVOS, VERSION_NVMRC, ENGINES } = require('../../fixtures/deploy01/contratoDeploy01');

describe('[DEPLOY-01 F] versión de Node obligatoria', () => {
  test(`[F1] .nvmrc contiene ${VERSION_NVMRC}`, () => {
    expect(fs.existsSync(ARCHIVOS.nvmrc)).toBe(true);
    expect(fs.readFileSync(ARCHIVOS.nvmrc, 'utf8').trim()).toBe(VERSION_NVMRC);
  });

  test(`[F2] package.json tiene "engines": ${JSON.stringify(ENGINES)}`, () => {
    const paquete = JSON.parse(fs.readFileSync(ARCHIVOS.packageJson, 'utf8'));

    expect(paquete.engines).toStrictEqual(ENGINES);
  });
});
