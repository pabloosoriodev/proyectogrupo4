// npm run build:api — empaqueta las Lambdas de la API (salud y catálogo de HU-03) con esbuild antes de `sam build`.
// El resultado (handler + shared/ + pg + dotenv en un solo archivo) va a infra/dist/api, que es el
// CodeUri de la función. Así `sam build` no ejecuta npm sobre el monorepo: su paso NpmUpdate
// podaba node_modules con npm 10 (Node 22).
const fs = require('node:fs/promises');
const path = require('node:path');
const esbuild = require('esbuild');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const HANDLERS_DIR = path.join(ROOT_DIR, 'api', 'src', 'handlers');
const OUT_DIR = path.join(ROOT_DIR, 'infra', 'dist', 'api');
// Bundle de CA de RDS: el código empaquetado lo busca junto a sí (DEPLOY-01, casos I2 e I8).
const RDS_CA_BUNDLE = path.join(ROOT_DIR, 'infra', 'certs', 'rds-global-bundle.pem');

// package.json sin dependencias: el builder de Node de SAM lo exige, pero no tiene nada que instalar.
const FUNCTION_MANIFEST = {
  name: 'api-functions',
  version: '0.1.0',
  private: true,
};

async function main() {
  try {
    await fs.rm(OUT_DIR, { recursive: true, force: true });
    await esbuild.build({
      entryPoints: [path.join(HANDLERS_DIR, 'health.js'), path.join(HANDLERS_DIR, 'catalogo.js')],
      outdir: OUT_DIR,
      bundle: true,
      platform: 'node',
      target: 'node22',
      format: 'cjs',
      // Módulo nativo opcional de pg que no se usa.
      external: ['pg-native', '@aws-sdk/*'],
      logLevel: 'warning',
    });
    await fs.copyFile(RDS_CA_BUNDLE, path.join(OUT_DIR, path.basename(RDS_CA_BUNDLE)));
    await fs.writeFile(
      path.join(OUT_DIR, 'package.json'),
      `${JSON.stringify(FUNCTION_MANIFEST, null, 2)}\n`,
    );
    console.info(
      JSON.stringify({
        level: 'info',
        message: 'Lambdas de la API empaquetadas',
        outDir: path.relative(ROOT_DIR, OUT_DIR),
      }),
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Falló el empaquetado de la Lambda',
        error: error.message,
      }),
    );
    process.exitCode = 1;
  }
}

main();
