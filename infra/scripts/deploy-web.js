// npm run deploy:web — compila y sube la web a S3 + CloudFront (DEPLOY-01, sección H).
// Uso: node infra/scripts/deploy-web.js [prod]. Solo prod tiene web (HabilitarWeb, D11); con dev
// se bloquea. Destino y URL de la API salen de las salidas del stack, no se escriben a mano.
const fs = require('node:fs');
const path = require('node:path');
const {
  ENTORNOS,
  bloquear,
  comprobarGates,
  correr,
  ejecutar,
  log,
  preguntar,
} = require('./deploy/comun');

const DIRECTORIO_WEB = 'web/dist';

function leerSalidas({ stack, region }) {
  const { codigo, salida } = ejecutar(
    'aws',
    ['cloudformation', 'describe-stacks', '--stack-name', stack, '--region', region],
    { capturar: true },
  );
  if (codigo !== 0) {
    bloquear(
      `no se pudo leer el stack ${stack} (aws cloudformation describe-stacks, código ${codigo})`,
    );
  }
  let salidas;
  try {
    salidas = JSON.parse(salida).Stacks[0].Outputs;
  } catch {
    bloquear(`la respuesta de describe-stacks de ${stack} no es el JSON esperado`);
  }
  const valores = Object.fromEntries((salidas ?? []).map((s) => [s.OutputKey, s.OutputValue]));
  for (const clave of ['WebBucketName', 'WebDistributionId', 'HttpApiUrl']) {
    if (!valores[clave]) {
      bloquear(`el stack ${stack} no tiene la salida ${clave}`);
    }
  }
  return valores;
}

async function principal() {
  const entorno = process.argv[2] ?? 'prod';
  if (!Object.hasOwn(ENTORNOS, entorno)) {
    bloquear(`entorno desconocido "${entorno}"; usa prod`);
  }
  // H0: dev no tiene web; se bloquea antes de leer git y sin llamar a aws.
  if (entorno !== 'prod') {
    bloquear(`el entorno ${entorno} no tiene web`);
  }
  // H1: mismos bloqueos que el despliegue del stack.
  const { commit, version } = comprobarGates(entorno);

  // H2
  const {
    WebBucketName: bucket,
    WebDistributionId: distribucion,
    HttpApiUrl,
  } = leerSalidas(ENTORNOS[entorno]);

  // H3
  log('Compilando la web', { apiUrl: HttpApiUrl, version });
  const build = ejecutar('npm', ['run', 'build', '--workspace', 'web'], {
    env: { VITE_API_URL: HttpApiUrl },
  });
  if (build.codigo !== 0) {
    bloquear(`la compilación de la web falló con código ${build.codigo}`);
  }
  fs.mkdirSync(DIRECTORIO_WEB, { recursive: true });
  fs.writeFileSync(
    path.join(DIRECTORIO_WEB, 'version.json'),
    `${JSON.stringify({ commit, version })}\n`,
  );

  // H4: cualquier respuesta distinta de "s" termina sin subir nada.
  const respuesta = await preguntar(`¿Subir la web ${version} a ${bucket}? (s/N) `);
  if (respuesta.trim() !== 's') {
    log('Subida cancelada: no se subió nada');
    return 0;
  }

  // H5: primero los archivos con hash, al final index.html y version.json, y se invalida solo
  // lo que cambia. H6: el primero que falla detiene la subida.
  const destino = `s3://${bucket}`;
  const pasos = [
    [
      's3',
      'sync',
      DIRECTORIO_WEB,
      destino,
      '--delete',
      '--exclude',
      'index.html',
      '--exclude',
      'version.json',
    ],
    [
      's3',
      'cp',
      `${DIRECTORIO_WEB}/index.html`,
      `${destino}/index.html`,
      '--cache-control',
      'no-cache',
    ],
    [
      's3',
      'cp',
      `${DIRECTORIO_WEB}/version.json`,
      `${destino}/version.json`,
      '--cache-control',
      'no-cache',
    ],
    [
      'cloudfront',
      'create-invalidation',
      '--distribution-id',
      distribucion,
      '--paths',
      '/index.html',
      '/version.json',
    ],
  ];
  for (const argumentos of pasos) {
    log('Subiendo la web', { paso: `aws ${argumentos.slice(0, 2).join(' ')}` });
    const { codigo } = ejecutar('aws', argumentos);
    if (codigo !== 0) {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'La subida de la web se detuvo',
          paso: `aws ${argumentos.slice(0, 2).join(' ')}`,
          codigo,
        }),
      );
      return 1;
    }
  }
  log('Web subida', { bucket, version });
  return 0;
}

correr(principal);
