'use strict';

/**
 * Contrato DEPLOY-01 v3.1, secciones G (`npm run deploy:dev` y `deploy:prod`) y H
 * (`npm run deploy:web`). Cada prueba ejecuta el script en un clon temporal del repositorio, con
 * `npm`, `sam`, `aws` y `node` falsos en el `PATH` (nunca se llama a AWS) y `git` real sobre el
 * clon. Ver `tests/helpers/entornoDeploy.js`.
 *
 * H0: el entorno de `deploy:web` se elige con `npm run deploy:web -- dev` (sin argumento = prod);
 * viene de la v3.2 (decisión 22, pendiente de aprobación del humano).
 */

const { crearEntornoDeploy } = require('../../helpers/entornoDeploy');

jest.setTimeout(120000);

const PREFIJO = 'DEPLOY BLOQUEADO: ';
const ETIQUETA = 'v1.2.3';
const NODE_EXIGIDO = 'v22.23.4';

const CHECKS_PROD = [
  'npm ci',
  'npm run lint',
  'npm run test',
  'npm run test:integration',
  'npm audit --omit=dev --audit-level=high',
  'sam validate --lint --template-file infra/template.yaml',
  'npm run build',
];
const CHECKS_DEV = CHECKS_PROD.filter((comando) => comando !== 'npm run test:integration');

const ENTORNOS = {
  prod: { script: 'deploy:prod', checks: CHECKS_PROD, etiquetas: [ETIQUETA], rama: 'main' },
  dev: { script: 'deploy:dev', checks: CHECKS_DEV, etiquetas: [], rama: 'feature/prueba' },
};

const SALIDAS = {
  HttpApiUrl: 'https://api.prueba.test',
  WebUrl: 'https://web.prueba.test',
  WebBucketName: 'bucket-de-prueba',
  WebDistributionId: 'DISTRIBUCION1',
  DbEndpoint: 'base.prueba.test',
};

const esDeploy = (comando) => comando.startsWith('sam deploy');
const usaAws = (comando) => comando.startsWith('aws ');

describe('[DEPLOY-01 G/H] scripts de despliegue con comandos falsos', () => {
  let entorno;

  beforeAll(() => {
    entorno = crearEntornoDeploy();
  });
  afterAll(() => entorno?.cerrar());

  function esperarBloqueo(resultado, ...fragmentos) {
    expect({ codigo: resultado.codigo, detalle: resultado.descripcion }).toMatchObject({
      codigo: 1,
    });
    expect(resultado.lineasDeBloqueo).toHaveLength(1);
    expect(resultado.lineasDeBloqueo[0].startsWith(PREFIJO)).toBe(true);
    for (const fragmento of fragmentos) expect(resultado.lineasDeBloqueo[0]).toContain(fragmento);
  }

  describe.each(Object.entries(ENTORNOS))(
    '[G] %s',
    (nombre, { script, checks, etiquetas, rama }) => {
      const estadoOk = { rama, etiquetas };

      describe('gates (sin sam deploy en ningún bloqueo)', () => {
        if (nombre === 'prod') {
          test('[G1] la rama no es main → bloqueo que nombra la rama', async () => {
            entorno.preparar({ ...estadoOk, rama: 'feature/otra-rama' });

            const resultado = await entorno.ejecutar(script);

            esperarBloqueo(resultado, 'feature/otra-rama');
            expect(resultado.comandos.filter(esDeploy)).toEqual([]);
          });

          test('[G3] HEAD sin etiqueta vX.Y.Z → bloqueo', async () => {
            entorno.preparar({ ...estadoOk, etiquetas: [] });

            const resultado = await entorno.ejecutar(script);

            esperarBloqueo(resultado);
            expect(resultado.comandos.filter(esDeploy)).toEqual([]);
          });

          test('[G3] una etiqueta que no es vX.Y.Z no cuenta → bloqueo', async () => {
            entorno.preparar({ ...estadoOk, etiquetas: ['prueba', 'v1.2'] });

            const resultado = await entorno.ejecutar(script);

            esperarBloqueo(resultado);
            expect(resultado.comandos.filter(esDeploy)).toEqual([]);
          });
        } else {
          test('[G1] en dev cualquier rama es válida y no hace falta etiqueta', async () => {
            entorno.preparar({ rama: 'cualquier/rama', etiquetas: [] });

            const resultado = await entorno.ejecutar(script);

            expect(resultado.codigo).toBe(0);
            expect(resultado.lineasDeBloqueo).toEqual([]);
            expect(resultado.comandos.some(esDeploy)).toBe(true);
          });
        }

        test('[G2] cambios sin commit → bloqueo', async () => {
          entorno.preparar({ ...estadoOk, sucio: true });

          const resultado = await entorno.ejecutar(script);

          esperarBloqueo(resultado);
          expect(resultado.comandos.filter(esDeploy)).toEqual([]);
        });

        test('[G4] node -v distinto de v22.23.4 → bloqueo que muestra la versión encontrada', async () => {
          entorno.preparar(estadoOk);

          const resultado = await entorno.ejecutar(script, { nodeVersion: 'v24.21.0' });

          esperarBloqueo(resultado, 'v24.21.0');
          expect(resultado.comandos.filter(esDeploy)).toEqual([]);
        });
      });

      test(`[G5] con todo bien ejecuta los checks en orden${nombre === 'dev' ? ' (sin test:integration)' : ''} y después sam deploy`, async () => {
        entorno.preparar(estadoOk);

        const resultado = await entorno.ejecutar(script, { nodeVersion: NODE_EXIGIDO });

        expect({ codigo: resultado.codigo, detalle: resultado.descripcion }).toMatchObject({
          codigo: 0,
        });
        expect(resultado.comandos.slice(0, checks.length)).toEqual(checks);
        expect(resultado.comandos).toHaveLength(checks.length + 1);
      });

      const PALABRA_DEL_CHECK = {
        'npm ci': 'npm ci',
        'npm run lint': 'lint',
        'npm run test': 'test',
        'npm run test:integration': 'integration',
        'npm audit --omit=dev --audit-level=high': 'audit',
        'sam validate --lint --template-file infra/template.yaml': 'validate',
        'npm run build': 'build',
      };
      test.each(checks.map((comando) => [comando, PALABRA_DEL_CHECK[comando]]))(
        '[G6] si "%s" falla → bloqueo que nombra el check y no se ejecutan los siguientes',
        async (comando, palabra) => {
          entorno.preparar(estadoOk);

          const resultado = await entorno.ejecutar(script, { falla: [comando] });

          esperarBloqueo(resultado, palabra);
          expect(resultado.comandos).toEqual(checks.slice(0, checks.indexOf(comando) + 1));
        },
      );

      test('[G7] sam deploy con exactamente los argumentos del contrato y sin fijar un perfil de AWS', async () => {
        const { sha } = entorno.preparar(estadoOk);

        const resultado = await entorno.ejecutar(script, {
          entorno: { AWS_PROFILE: 'perfil-del-humano' },
        });

        const esperado =
          nombre === 'prod'
            ? `sam deploy --config-file infra/samconfig.toml --config-env prod --tags commit=${sha} version=${ETIQUETA}`
            : `sam deploy --config-file infra/samconfig.toml --config-env dev --tags commit=${sha} entorno=dev`;
        expect(resultado.comandos.filter(esDeploy)).toEqual([esperado]);
        const llamada = resultado.llamadas.find(
          ({ nombre: n, args }) => n === 'sam' && args[0] === 'deploy',
        );
        expect(llamada.env.AWS_PROFILE).toBe('perfil-del-humano');
        expect(resultado.comandos.join(' ')).not.toContain('--profile');
      });

      test.each([0, 2, 7])(
        '[G8] sam deploy termina con código %i → el comando termina con el mismo código',
        async (codigoSam) => {
          entorno.preparar(estadoOk);

          const resultado = await entorno.ejecutar(script, { codigoSam });

          expect({ codigo: resultado.codigo, detalle: resultado.descripcion }).toMatchObject({
            codigo: codigoSam,
          });
        },
      );
    },
  );

  describe('[H] deploy:web', () => {
    const SCRIPT = 'deploy:web';
    const estadoOk = { rama: 'main', etiquetas: [ETIQUETA] };
    const BUCKET = SALIDAS.WebBucketName;
    const SUBIDA = [
      `aws s3 sync web/dist s3://${BUCKET} --delete --exclude index.html --exclude version.json`,
      `aws s3 cp web/dist/index.html s3://${BUCKET}/index.html --cache-control no-cache`,
      `aws s3 cp web/dist/version.json s3://${BUCKET}/version.json --cache-control no-cache`,
      `aws cloudfront create-invalidation --distribution-id ${SALIDAS.WebDistributionId} --paths /index.html /version.json`,
    ];
    const ejecutarWeb = (opciones = {}) =>
      entorno.ejecutar(SCRIPT, { salidas: SALIDAS, stdin: 's\n', ...opciones });

    test('[H0] npm run deploy:web -- dev → "DEPLOY BLOQUEADO: el entorno dev no tiene web" sin llamar a aws (v3.2, decisión 22)', async () => {
      entorno.preparar({ rama: 'feature/prueba', etiquetas: [] });

      const resultado = await ejecutarWeb({ argumentos: ['dev'] });

      esperarBloqueo(resultado);
      expect(resultado.lineasDeBloqueo[0].trim()).toBe(
        'DEPLOY BLOQUEADO: el entorno dev no tiene web',
      );
      expect(resultado.comandos.filter(usaAws)).toEqual([]);
    });

    describe('[H1] mismos bloqueos que G1–G4, sin llamar a aws', () => {
      test('rama distinta de main', async () => {
        entorno.preparar({ ...estadoOk, rama: 'feature/otra-rama' });

        const resultado = await ejecutarWeb();

        esperarBloqueo(resultado, 'feature/otra-rama');
        expect(resultado.comandos.filter(usaAws)).toEqual([]);
      });

      test('cambios sin commit', async () => {
        entorno.preparar({ ...estadoOk, sucio: true });

        const resultado = await ejecutarWeb();

        esperarBloqueo(resultado);
        expect(resultado.comandos.filter(usaAws)).toEqual([]);
      });

      test('HEAD sin etiqueta vX.Y.Z', async () => {
        entorno.preparar({ ...estadoOk, etiquetas: [] });

        const resultado = await ejecutarWeb();

        esperarBloqueo(resultado);
        expect(resultado.comandos.filter(usaAws)).toEqual([]);
      });

      test('node -v distinto de v22.23.4', async () => {
        entorno.preparar(estadoOk);

        const resultado = await ejecutarWeb({ nodeVersion: 'v24.21.0' });

        esperarBloqueo(resultado, 'v24.21.0');
        expect(resultado.comandos.filter(usaAws)).toEqual([]);
      });
    });

    test('[H2] lee WebBucketName, WebDistributionId y HttpApiUrl del stack comparador-prod en us-east-1', async () => {
      entorno.preparar(estadoOk);

      const resultado = await ejecutarWeb();

      const lectura = resultado.comandos.find((comando) =>
        comando.startsWith('aws cloudformation describe-stacks'),
      );
      expect(lectura).toBeDefined();
      expect(lectura).toContain('--stack-name comparador-prod');
      expect(lectura).toContain('--region us-east-1');
    });

    test('[H3] compila la web con VITE_API_URL = HttpApiUrl y escribe web/dist/version.json con el commit y la versión', async () => {
      const { sha } = entorno.preparar(estadoOk);

      const resultado = await ejecutarWeb();

      expect(
        resultado.llamadas.filter(({ env }) => env.VITE_API_URL === SALIDAS.HttpApiUrl).length,
      ).toBeGreaterThan(0);
      expect(JSON.parse(entorno.leer('web/dist/version.json'))).toEqual({
        commit: sha,
        version: ETIQUETA,
      });
    });

    describe('[H4] confirmación', () => {
      test('pregunta "¿Subir la web <etiqueta> a <bucket>? (s/N)"', async () => {
        entorno.preparar(estadoOk);

        const resultado = await ejecutarWeb({ stdin: 'n\n' });

        expect(`${resultado.stdout}${resultado.stderr}`).toContain(
          `¿Subir la web ${ETIQUETA} a ${BUCKET}? (s/N)`,
        );
      });

      test.each([
        ['n', 'n\n'],
        ['Enter', '\n'],
        ['fin de la entrada', ''],
        ['si', 'si\n'],
        ['S mayúscula', 'S\n'],
      ])('con "%s" termina con código 0 sin subir nada', async (_caso, stdin) => {
        entorno.preparar(estadoOk);

        const resultado = await ejecutarWeb({ stdin });

        expect({ codigo: resultado.codigo, detalle: resultado.descripcion }).toMatchObject({
          codigo: 0,
        });
        expect(resultado.comandos.filter((c) => /^aws (s3|cloudfront)/.test(c))).toEqual([]);
      });
    });

    test('[H5] con "s" sube en este orden: sync, index.html, version.json e invalidación', async () => {
      entorno.preparar(estadoOk);

      const resultado = await ejecutarWeb();

      expect({ codigo: resultado.codigo, detalle: resultado.descripcion }).toMatchObject({
        codigo: 0,
      });
      expect(resultado.comandos.filter((c) => /^aws (s3|cloudfront)/.test(c))).toEqual(SUBIDA);
    });

    test.each([0, 1, 2, 3])(
      '[H6] si falla el comando %i de la subida → código 1 y no ejecuta los siguientes',
      async (indice) => {
        entorno.preparar(estadoOk);

        const resultado = await ejecutarWeb({ falla: [SUBIDA[indice]] });

        expect({ codigo: resultado.codigo, detalle: resultado.descripcion }).toMatchObject({
          codigo: 1,
        });
        expect(resultado.comandos.filter((c) => /^aws (s3|cloudfront)/.test(c))).toEqual(
          SUBIDA.slice(0, indice + 1),
        );
      },
    );
  });
});
