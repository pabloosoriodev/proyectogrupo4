'use strict';

/**
 * Script de REFERENCIA, escrito por el TESTER solo para comprobar el arnés de `entornoDeploy.js`
 * (envoltorios falsos, repositorio temporal, lectura de llamadas). No es el script del DEV y no
 * se usa para verificar el contrato: sigue el texto del contrato (G y H) de la forma más literal.
 *
 * Uso: `node scriptReferencia.js stack dev|prod` o `node scriptReferencia.js web [dev|prod]`.
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawnSync } = require('child_process');

const ES_WINDOWS = process.platform === 'win32';
const [modo, entornoPedido = 'prod'] = process.argv.slice(2);
const entorno = modo === 'stack' ? entornoPedido : 'prod';

function bloquear(motivo) {
  console.error(`DEPLOY BLOQUEADO: ${motivo}`);
  process.exit(1);
}

function ejecutar(comando, args, opciones = {}) {
  return spawnSync(comando, args, {
    shell: ES_WINDOWS,
    encoding: 'utf8',
    stdio: opciones.heredar ? 'inherit' : 'pipe',
    env: { ...process.env, ...(opciones.env || {}) },
  });
}

function git(...args) {
  return ejecutar('git', args).stdout.trim();
}

const rama = git('rev-parse', '--abbrev-ref', 'HEAD');
if (entorno === 'prod' && rama !== 'main') bloquear(`la rama es ${rama}, no main`);
if (git('status', '--porcelain')) bloquear('hay cambios sin commit');
const etiqueta = git('tag', '--points-at', 'HEAD')
  .split(/\r?\n/)
  .find((nombre) => /^v\d+\.\d+\.\d+$/.test(nombre));
if (entorno === 'prod' && !etiqueta) bloquear('HEAD no tiene una etiqueta vX.Y.Z');
const nodeVersion = ejecutar('node', ['-v']).stdout.trim();
if (nodeVersion !== 'v22.23.4') bloquear(`Node ${nodeVersion}, se exige v22.23.4`);
const sha = git('rev-parse', 'HEAD');

if (modo === 'stack') {
  const checks = [
    ['npm', ['ci']],
    ['npm', ['run', 'lint']],
    ['npm', ['run', 'test']],
    ...(entorno === 'dev' ? [] : [['npm', ['run', 'test:integration']]]),
    ['npm', ['audit', '--omit=dev', '--audit-level=high']],
    ['sam', ['validate', '--lint', '--template-file', 'infra/template.yaml']],
    ['npm', ['run', 'build']],
  ];
  for (const [comando, args] of checks) {
    if (ejecutar(comando, args, { heredar: true }).status !== 0) {
      bloquear(`falló ${[comando, ...args].join(' ')}`);
    }
  }
  const etiquetas =
    entorno === 'prod'
      ? [`commit=${sha}`, `version=${etiqueta}`]
      : [`commit=${sha}`, 'entorno=dev'];
  const resultado = ejecutar(
    'sam',
    [
      'deploy',
      '--config-file',
      'infra/samconfig.toml',
      '--config-env',
      entorno,
      '--tags',
      ...etiquetas,
    ],
    { heredar: true },
  );
  process.exit(resultado.status);
}

const stack = ejecutar('aws', [
  'cloudformation',
  'describe-stacks',
  '--stack-name',
  'comparador-prod',
  '--region',
  'us-east-1',
]);
const salidas = Object.fromEntries(
  JSON.parse(stack.stdout).Stacks[0].Outputs.map((o) => [o.OutputKey, o.OutputValue]),
);
const build = ejecutar('npm', ['run', 'build:web'], {
  heredar: true,
  env: { VITE_API_URL: salidas.HttpApiUrl },
});
if (build.status !== 0) process.exit(1);
fs.mkdirSync(path.join('web', 'dist'), { recursive: true });
fs.writeFileSync(
  path.join('web', 'dist', 'version.json'),
  JSON.stringify({ commit: sha, version: etiqueta }),
);
const dialogo = readline.createInterface({ input: process.stdin, output: process.stdout });
dialogo.question(`¿Subir la web ${etiqueta} a ${salidas.WebBucketName}? (s/N) `, (respuesta) => {
  dialogo.close();
  if (respuesta.trim() !== 's') process.exit(0);
  const bucket = `s3://${salidas.WebBucketName}`;
  const pasos = [
    [
      's3',
      'sync',
      'web/dist',
      bucket,
      '--delete',
      '--exclude',
      'index.html',
      '--exclude',
      'version.json',
    ],
    ['s3', 'cp', 'web/dist/index.html', `${bucket}/index.html`, '--cache-control', 'no-cache'],
    ['s3', 'cp', 'web/dist/version.json', `${bucket}/version.json`, '--cache-control', 'no-cache'],
    [
      'cloudfront',
      'create-invalidation',
      '--distribution-id',
      salidas.WebDistributionId,
      '--paths',
      '/index.html',
      '/version.json',
    ],
  ];
  for (const args of pasos) {
    if (ejecutar('aws', args, { heredar: true }).status !== 0) process.exit(1);
  }
});
