// Piezas comunes de npm run deploy:dev, deploy:prod y deploy:web (DEPLOY-01, secciones G y H).
// Cada bloqueo termina con código 1 y una línea en la salida de error que empieza con
// "DEPLOY BLOQUEADO: " (decisión 10). Nunca se fija un perfil de AWS: se usa el que el humano tenga
// activo (AWS_PROFILE).
const { spawnSync } = require('node:child_process');
const readline = require('node:readline');

const PREFIJO_BLOQUEO = 'DEPLOY BLOQUEADO: ';
const NODE_REQUERIDO = 'v22.23.4';
const FORMATO_ETIQUETA = /^v\d+\.\d+\.\d+$/;

// Stack y región de cada entorno (nombres que no se negocian del contrato).
const ENTORNOS = {
  dev: { stack: 'comparador-dev', region: 'us-east-2' },
  prod: { stack: 'comparador-prod', region: 'us-east-1' },
};

class Bloqueo extends Error {}

function bloquear(motivo) {
  throw new Bloqueo(motivo);
}

function log(message, fields = {}) {
  console.info(JSON.stringify({ level: 'info', message, ...fields }));
}

const ES_WINDOWS = process.platform === 'win32';

// En Windows `npm`, `sam` y `aws` son archivos .cmd: necesitan la shell. Los argumentos se limitan
// a caracteres seguros para que ninguno pueda interpretarse como orden de la shell.
function argumentoSeguro(argumento) {
  if (!/^[\w./:=@%+,-]+$/.test(argumento)) {
    throw new Error(`Argumento no permitido en un comando externo: ${argumento}`);
  }
  return argumento;
}

function ejecutar(comando, argumentos, { capturar = false, env } = {}) {
  const opciones = {
    encoding: 'utf8',
    stdio: capturar ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    env: env ? { ...process.env, ...env } : process.env,
  };
  const resultado = ES_WINDOWS
    ? spawnSync([comando, ...argumentos.map(argumentoSeguro)].join(' '), {
        ...opciones,
        shell: true,
      })
    : spawnSync(comando, argumentos, opciones);
  return {
    codigo: resultado.status ?? 1,
    salida: resultado.stdout ?? '',
    error: resultado.error,
  };
}

function git(argumentos) {
  const resultado = ejecutar('git', argumentos, { capturar: true });
  if (resultado.codigo !== 0) {
    bloquear(`no se pudo ejecutar git ${argumentos.join(' ')}`);
  }
  return resultado.salida.trim();
}

/**
 * Gates G1 a G4 (H1 los repite). `entorno` decide cuáles aplican: la rama main y la etiqueta
 * vX.Y.Z solo se exigen en prod. Devuelve { commit, version }.
 */
function comprobarGates(entorno) {
  if (entorno === 'prod') {
    const rama = git(['rev-parse', '--abbrev-ref', 'HEAD']);
    if (rama !== 'main') {
      bloquear(`prod solo se despliega desde la rama main; la rama actual es ${rama}`);
    }
  }
  if (git(['status', '--porcelain']) !== '') {
    bloquear('hay cambios sin commit (git status --porcelain no está vacío)');
  }
  let version = null;
  if (entorno === 'prod') {
    const etiquetas = git(['tag', '--points-at', 'HEAD'])
      .split(/\r?\n/)
      .map((e) => e.trim())
      .filter((e) => FORMATO_ETIQUETA.test(e));
    if (etiquetas.length === 0) {
      bloquear('HEAD no tiene una etiqueta vX.Y.Z (por ejemplo v1.0.0)');
    }
    version = etiquetas.sort(compararVersiones).at(-1);
  }
  if (process.version !== NODE_REQUERIDO) {
    bloquear(`se requiere Node ${NODE_REQUERIDO} y se encontró ${process.version}`);
  }
  return { commit: git(['rev-parse', 'HEAD']), version };
}

// Pregunta una línea por la entrada estándar; sin respuesta (entrada cerrada) devuelve ''.
function preguntar(pregunta) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    let respondida = false;
    rl.question(pregunta, (respuesta) => {
      respondida = true;
      rl.close();
      resolve(respuesta);
    });
    rl.on('close', () => {
      if (!respondida) {
        resolve('');
      }
    });
  });
}

// Orden numérico de vX.Y.Z (v1.10.0 va después de v1.9.0).
function compararVersiones(a, b) {
  const [x, y] = [a, b].map((v) => v.slice(1).split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** Ejecuta `principal` y traduce un Bloqueo a la línea "DEPLOY BLOQUEADO: …" y código 1. */
async function correr(principal) {
  try {
    process.exitCode = await principal();
  } catch (error) {
    if (error instanceof Bloqueo) {
      console.error(`${PREFIJO_BLOQUEO}${error.message}`);
    } else {
      console.error(JSON.stringify({ level: 'error', message: error.message }));
    }
    process.exitCode = 1;
  }
}

module.exports = {
  ENTORNOS,
  PREFIJO_BLOQUEO,
  Bloqueo,
  bloquear,
  comprobarGates,
  correr,
  ejecutar,
  log,
  preguntar,
};
