// npm run deploy:dev | deploy:prod — gates y despliegue del stack (DEPLOY-01, sección G).
// Uso: node infra/scripts/deploy.js <dev|prod>. Nunca toca AWS si un gate o un check falla; el
// despliegue lo hace `sam deploy` con confirm_changeset (pide confirmación a la persona).
const { ENTORNOS, bloquear, comprobarGates, correr, ejecutar, log } = require('./deploy/comun');

const PLANTILLA = 'infra/template.yaml';
const CONFIG = 'infra/samconfig.toml';

// G5: orden exacto. En dev se omiten las pruebas de integración: necesitan el RDS de dev, que crea
// el primer despliegue (decisión 19).
function checks(entorno) {
  return [
    ['npm', ['ci']],
    ['npm', ['run', 'lint']],
    ['npm', ['run', 'test']],
    ...(entorno === 'prod' ? [['npm', ['run', 'test:integration']]] : []),
    ['npm', ['audit', '--omit=dev', '--audit-level=high']],
    ['sam', ['validate', '--lint', '--template-file', PLANTILLA]],
    ['npm', ['run', 'build']],
  ];
}

async function principal() {
  const entorno = process.argv[2];
  if (!Object.hasOwn(ENTORNOS, entorno)) {
    bloquear(`entorno desconocido "${entorno ?? ''}"; usa dev o prod`);
  }
  const { commit, version } = comprobarGates(entorno);

  for (const [comando, argumentos] of checks(entorno)) {
    const texto = [comando, ...argumentos].join(' ');
    log('Ejecutando check', { check: texto });
    const { codigo } = ejecutar(comando, argumentos);
    if (codigo !== 0) {
      // G6: se detiene en el primero que falla.
      bloquear(`el check "${texto}" falló con código ${codigo}`);
    }
  }

  // G7: etiquetas del stack; prod lleva la versión, dev el entorno.
  const etiquetas = [`commit=${commit}`, entorno === 'prod' ? `version=${version}` : 'entorno=dev'];
  log('Desplegando', { entorno, stack: ENTORNOS[entorno].stack, commit });
  // G8: el código de salida es el de sam.
  return ejecutar('sam', [
    'deploy',
    '--config-file',
    CONFIG,
    '--config-env',
    entorno,
    '--tags',
    ...etiquetas,
  ]).codigo;
}

correr(principal);
