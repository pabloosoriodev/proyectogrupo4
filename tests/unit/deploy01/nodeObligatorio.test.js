'use strict';

/**
 * Contrato DEPLOY-01 v3, sección F: versión de Node obligatoria (`.nvmrc`, `engines`, `.npmrc`).
 *
 * F3 no ejecuta `npm ci` en el repositorio (borraría `node_modules`): copia `package.json`,
 * `package-lock.json` y `.npmrc` a una carpeta temporal y ejecuta allí `npm ci --dry-run`. Solo
 * demuestra el rechazo si el Node/npm de esta máquina NO cumple `engines` (el contrato pide probarlo
 * con Node 26 / npm 12); con Node 22 / npm 10 queda NO EJECUTADA.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const { VERSION_NVMRC, ENGINES } = require('../../fixtures/deploy01/contratoDeploy01');

const ES_WINDOWS = process.platform === 'win32';

function leer(archivo) {
  return fs.readFileSync(path.join(RAIZ_REPO, archivo), 'utf8');
}

function versionDeNpm() {
  const resultado = spawnSync(
    ES_WINDOWS ? 'npm --version' : 'npm',
    ES_WINDOWS ? [] : ['--version'],
    {
      shell: ES_WINDOWS,
      encoding: 'utf8',
    },
  );
  return resultado.stdout.trim();
}

describe('[DEPLOY-01 F] versión de Node obligatoria', () => {
  test('[F1] .nvmrc contiene 22.23.4', () => {
    expect(leer('.nvmrc').trim()).toBe(VERSION_NVMRC);
  });

  test('[F2] package.json: "engines": { "node": "22.x", "npm": "10.x" }', () => {
    expect(JSON.parse(leer('package.json')).engines).toEqual(ENGINES);
  });

  test('[F3] .npmrc tiene engine-strict=true', () => {
    expect(leer('.npmrc')).toMatch(/^\s*engine-strict\s*=\s*true\s*$/m);
  });

  const cumpleEngines = process.version.startsWith('v22.') && versionDeNpm().split('.')[0] === '10';
  const siNoCumple = cumpleEngines ? test.skip : test;

  siNoCumple(
    '[F3] con un Node/npm fuera de engines, npm ci falla con EBADENGINE (dry-run en una copia temporal)',
    () => {
      const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy01-f3-'));
      try {
        for (const archivo of ['package.json', 'package-lock.json', '.npmrc']) {
          fs.copyFileSync(path.join(RAIZ_REPO, archivo), path.join(carpeta, archivo));
        }
        const entorno = Object.fromEntries(
          Object.entries(process.env).filter(([clave]) => !/^npm_config_/i.test(clave)),
        );

        const resultado = spawnSync(
          ES_WINDOWS ? 'npm ci --dry-run --ignore-scripts' : 'npm',
          ES_WINDOWS ? [] : ['ci', '--dry-run', '--ignore-scripts'],
          { cwd: carpeta, env: entorno, shell: ES_WINDOWS, encoding: 'utf8', timeout: 120000 },
        );

        expect(resultado.status).not.toBe(0);
        expect(`${resultado.stdout}${resultado.stderr}`).toContain('EBADENGINE');
      } finally {
        fs.rmSync(carpeta, { recursive: true, force: true });
      }
    },
  );
});
