'use strict';

/**
 * Prueba del arnés de G y H (`entornoDeploy.js`) con un script de referencia propio del TESTER.
 * No prueba código del DEV: si falla, el arnés no es confiable para `scriptsDeploy.test.js`.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const { crearEntornoDeploy } = require('../../helpers/entornoDeploy');

jest.setTimeout(120000);

const REFERENCIA = path
  .join(RAIZ_REPO, 'tests', 'fixtures', 'deploy01', 'scriptReferencia.js')
  .replace(/\\/g, '/');

function crearRepoDeReferencia() {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy01-origen-'));
  const git = (...args) => spawnSync('git', args, { cwd: carpeta, encoding: 'utf8' });
  git('init', '--quiet');
  git('config', 'user.email', 'tester@prueba.test');
  git('config', 'user.name', 'Tester');
  fs.writeFileSync(
    path.join(carpeta, 'package.json'),
    JSON.stringify({
      scripts: {
        'deploy:dev': `node "${REFERENCIA}" stack dev`,
        'deploy:prod': `node "${REFERENCIA}" stack prod`,
        'deploy:web': `node "${REFERENCIA}" web`,
      },
    }),
  );
  git('add', '.');
  git('commit', '--quiet', '-m', 'inicio');
  return carpeta;
}

describe('[arnés DEPLOY-01 G/H] envoltorios falsos, repositorio temporal y registro de llamadas', () => {
  let origen;
  let entorno;

  beforeAll(() => {
    origen = crearRepoDeReferencia();
    entorno = crearEntornoDeploy({ origen });
  });
  afterAll(() => {
    entorno.cerrar();
    fs.rmSync(origen, { recursive: true, force: true });
  });

  test('rama que no es main en prod → bloqueo con el prefijo, código 1 y sin sam', async () => {
    entorno.preparar({ rama: 'feature/x', etiquetas: ['v1.2.3'] });

    const resultado = await entorno.ejecutar('deploy:prod');

    expect(resultado.codigo).toBe(1);
    expect(resultado.lineasDeBloqueo).toEqual([expect.stringContaining('feature/x')]);
    expect(resultado.comandos).toEqual([]);
  });

  test('versión de Node falsa → bloqueo que muestra la versión', async () => {
    entorno.preparar({ rama: 'main', etiquetas: ['v1.2.3'] });

    const resultado = await entorno.ejecutar('deploy:prod', { nodeVersion: 'v20.1.0' });

    expect(resultado.codigo).toBe(1);
    expect(resultado.lineasDeBloqueo).toEqual([expect.stringContaining('v20.1.0')]);
  });

  test('cambios sin commit → bloqueo', async () => {
    entorno.preparar({ rama: 'main', etiquetas: ['v1.2.3'], sucio: true });

    const resultado = await entorno.ejecutar('deploy:prod');

    expect(resultado.lineasDeBloqueo).toHaveLength(1);
  });

  test('todo bien en prod → checks en orden, sam deploy con el SHA y la etiqueta, y su código de salida', async () => {
    const { sha } = entorno.preparar({ rama: 'main', etiquetas: ['v1.2.3'] });

    const resultado = await entorno.ejecutar('deploy:prod', {
      codigoSam: 3,
      entorno: { AWS_PROFILE: 'perfil-del-humano' },
    });

    expect(resultado.codigo).toBe(3);
    expect(resultado.comandos).toEqual([
      'npm ci',
      'npm run lint',
      'npm run test',
      'npm run test:integration',
      'npm audit --omit=dev --audit-level=high',
      'sam validate --lint --template-file infra/template.yaml',
      'npm run build',
      `sam deploy --config-file infra/samconfig.toml --config-env prod --tags commit=${sha} version=v1.2.3`,
    ]);
    const despliegue = resultado.llamadas.find(
      ({ nombre, args }) => nombre === 'sam' && args[0] === 'deploy',
    );
    expect(despliegue.env.AWS_PROFILE).toBe('perfil-del-humano');
  });

  test('un check que falla detiene los siguientes', async () => {
    entorno.preparar({ rama: 'main', etiquetas: ['v1.2.3'] });

    const resultado = await entorno.ejecutar('deploy:prod', { falla: ['npm run lint'] });

    expect(resultado.codigo).toBe(1);
    expect(resultado.comandos).toEqual(['npm ci', 'npm run lint']);
  });

  test('web: describe-stacks, build con VITE_API_URL, version.json y subida en orden con "s"', async () => {
    const { sha } = entorno.preparar({ rama: 'main', etiquetas: ['v1.2.3'] });

    const resultado = await entorno.ejecutar('deploy:web', {
      stdin: 's\n',
      salidas: {
        HttpApiUrl: 'https://api.prueba.test',
        WebBucketName: 'mi-bucket',
        WebDistributionId: 'DIST123',
      },
    });

    expect(resultado.codigo).toBe(0);
    expect(resultado.stdout).toContain('¿Subir la web v1.2.3 a mi-bucket? (s/N)');
    expect(resultado.comandos.at(-1)).toBe(
      'aws cloudfront create-invalidation --distribution-id DIST123 --paths /index.html /version.json',
    );
    expect(
      resultado.llamadas.some(({ env }) => env.VITE_API_URL === 'https://api.prueba.test'),
    ).toBe(true);
    expect(JSON.parse(entorno.leer('web/dist/version.json'))).toEqual({
      commit: sha,
      version: 'v1.2.3',
    });
  });
});
