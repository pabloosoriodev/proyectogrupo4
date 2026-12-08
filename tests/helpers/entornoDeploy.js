'use strict';

/**
 * Arnés de las pruebas de los scripts de despliegue (secciones G y H del contrato DEPLOY-01):
 *
 *  - un repositorio git temporal (clon local del repositorio, en su commit actual) donde se prepara
 *    la rama, los cambios sin commit y las etiquetas;
 *  - `npm`, `npx`, `sam`, `aws` y `node` falsos al frente del `PATH` (ver `comandoFalso.js`); el
 *    `PATH` no incluye la carpeta de la AWS CLI real, para que nada llegue a AWS;
 *  - `git` real, porque trabaja sobre el repositorio temporal.
 *
 * El script se ejecuta con el mismo comando que define `package.json` para `npm run <nombre>`
 * (sin pasar por `npm`, que antepondría su propia carpeta al `PATH`).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { RAIZ_REPO } = require('../fixtures/contrato');

const ES_WINDOWS = process.platform === 'win32';
const COMANDO_FALSO = path.join(RAIZ_REPO, 'tests', 'fixtures', 'deploy01', 'comandoFalso.js');
const VERSION_DE_NODE = path
  .join(RAIZ_REPO, 'tests', 'fixtures', 'deploy01', 'versionDeNode.js')
  .replace(/\\/g, '/');
const NOMBRES_FALSOS = ['npm', 'npx', 'sam', 'aws', 'node'];
const ESPERA_MS = 120000;

function git(cwd, ...args) {
  const resultado = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (resultado.status !== 0) {
    throw new Error(
      `git ${args.join(' ')} falló en ${cwd}: ${resultado.stderr || resultado.stdout}`,
    );
  }
  return resultado.stdout.trim();
}

function carpetaDeGit() {
  const resultado = spawnSync(ES_WINDOWS ? 'where' : 'which', ['git'], { encoding: 'utf8' });
  const primera = resultado.stdout.split(/\r?\n/).find(Boolean);
  return primera ? path.dirname(primera) : undefined;
}

function crearEnvoltorios(carpeta) {
  for (const nombre of NOMBRES_FALSOS) {
    if (ES_WINDOWS) {
      fs.writeFileSync(
        path.join(carpeta, `${nombre}.cmd`),
        `@echo off\r\n"${process.execPath}" "${COMANDO_FALSO}" ${nombre} %*\r\n`,
      );
    } else {
      const ruta = path.join(carpeta, nombre);
      fs.writeFileSync(
        ruta,
        `#!/bin/sh\nexec "${process.execPath}" "${COMANDO_FALSO}" ${nombre} "$@"\n`,
      );
      fs.chmodSync(ruta, 0o755);
    }
  }
}

function pathAislado(carpetaDeEnvoltorios) {
  const sistema = ES_WINDOWS
    ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32'), process.env.SystemRoot]
    : ['/usr/bin', '/bin'];
  return [carpetaDeEnvoltorios, path.dirname(process.execPath), carpetaDeGit(), ...sistema]
    .filter(Boolean)
    .join(path.delimiter);
}

/**
 * @param {{origen?: string}} opciones `origen`: repositorio a clonar (por defecto el del proyecto).
 */
function crearEntornoDeploy({ origen = RAIZ_REPO } = {}) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy01-'));
  const repo = path.join(raiz, 'repo');
  const envoltorios = path.join(raiz, 'bin');
  const registro = path.join(raiz, 'llamadas.jsonl');
  const gitConfig = path.join(raiz, 'gitconfig');
  fs.mkdirSync(envoltorios);
  crearEnvoltorios(envoltorios);
  fs.writeFileSync(
    gitConfig,
    '[user]\n\temail = tester@prueba.test\n\tname = Tester\n[safe]\n\tdirectory = *\n[core]\n\tautocrlf = false\n',
  );
  process.env.GIT_CONFIG_GLOBAL = gitConfig;
  spawnSync('git', ['clone', '--quiet', '--local', '--no-hardlinks', origen, repo], {
    encoding: 'utf8',
  });
  if (!fs.existsSync(path.join(repo, '.git'))) {
    throw new Error(`No se pudo clonar ${origen} en ${repo}`);
  }

  function limpiarEstado() {
    git(repo, 'reset', '--hard', '--quiet', 'HEAD');
    git(repo, 'clean', '-fdx', '--quiet');
    for (const etiqueta of git(repo, 'tag', '--list').split(/\r?\n/).filter(Boolean)) {
      git(repo, 'tag', '-d', etiqueta);
    }
    fs.rmSync(registro, { force: true });
  }

  return {
    repo,
    /** Deja el repositorio temporal en el estado pedido (rama, etiquetas, cambios sin commit). */
    preparar({ rama = 'main', etiquetas = [], sucio = false } = {}) {
      limpiarEstado();
      git(repo, 'checkout', '--quiet', '-B', rama);
      for (const etiqueta of etiquetas) git(repo, 'tag', etiqueta);
      if (sucio) fs.writeFileSync(path.join(repo, 'cambio-sin-commit.txt'), 'sucio\n');
      return { sha: git(repo, 'rev-parse', 'HEAD') };
    },
    /**
     * Ejecuta `npm run <script>` (su comando de package.json) en el repositorio temporal.
     * @param {string} script `deploy:dev`, `deploy:prod` o `deploy:web`
     * @param {object} [opciones]
     * @param {string} [opciones.nodeVersion] lo que responde `node -v`
     * @param {string[]} [opciones.falla] líneas de comando exactas que fallan (código 1)
     * @param {number} [opciones.codigoSam] código de salida de `sam deploy`
     * @param {string} [opciones.stdin] texto que se escribe en la entrada estándar
     * @param {Record<string,string>} [opciones.salidas] salidas del stack para `describe-stacks`
     * @param {Record<string,string>} [opciones.entorno] variables extra (por ejemplo AWS_PROFILE)
     * @param {string[]} [opciones.argumentos] lo que va después de `--` en `npm run <script> -- …`
     */
    ejecutar(
      script,
      {
        nodeVersion = 'v22.23.4',
        falla = [],
        codigoSam = 0,
        stdin = '',
        salidas = {},
        entorno = {},
        argumentos = [],
      } = {},
    ) {
      const paquete = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
      const definicion = paquete.scripts?.[script];
      const comando = definicion && [definicion, ...argumentos].join(' ');
      if (!comando) {
        return Promise.reject(new Error(`package.json no define el script "${script}"`));
      }
      const base = Object.fromEntries(
        Object.entries(process.env).filter(
          ([clave]) => !/^(path|aws_.*|npm_.*|vite_.*|fake_.*)$/i.test(clave),
        ),
      );
      const env = {
        ...base,
        PATH: pathAislado(envoltorios),
        GIT_CONFIG_GLOBAL: gitConfig,
        GIT_TERMINAL_PROMPT: '0',
        FAKE_LOG: registro,
        FAKE_NODE: nodeVersion,
        NODE_OPTIONS: `--require "${VERSION_DE_NODE}"`,
        FAKE_FALLAR: JSON.stringify(falla),
        FAKE_CODIGO_SAM: String(codigoSam),
        FAKE_SALIDAS: JSON.stringify(salidas),
        ...entorno,
      };
      fs.rmSync(registro, { force: true });
      return new Promise((resolve, reject) => {
        const proceso = spawn(comando, {
          cwd: repo,
          env,
          shell: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        let stdout = '';
        let stderr = '';
        proceso.stdout.on('data', (trozo) => (stdout += trozo));
        proceso.stderr.on('data', (trozo) => (stderr += trozo));
        proceso.stdin.on('error', () => {});
        proceso.stdin.end(stdin);
        const limite = setTimeout(() => {
          if (ES_WINDOWS)
            spawnSync('taskkill', ['/pid', String(proceso.pid), '/T', '/F'], { stdio: 'ignore' });
          else proceso.kill('SIGKILL');
          reject(new Error(`\`${comando}\` no terminó en ${ESPERA_MS} ms.\n${stdout}\n${stderr}`));
        }, ESPERA_MS);
        proceso.once('error', (error) => {
          clearTimeout(limite);
          reject(error);
        });
        proceso.once('close', (codigo) => {
          clearTimeout(limite);
          const llamadas = fs.existsSync(registro)
            ? fs
                .readFileSync(registro, 'utf8')
                .split(/\r?\n/)
                .filter(Boolean)
                .map((texto) => JSON.parse(texto))
                .filter(
                  ({ nombre, args }) =>
                    !(nombre === 'node' && /^-(v|-version)$/.test(args[0] || '')),
                )
            : [];
          const normalizar = (argumento) => argumento.replace(/\\/g, '/');
          resolve({
            codigo: codigo === null ? -1 : codigo,
            stdout,
            stderr,
            llamadas,
            /** Líneas de comando (`nombre arg arg…`) en orden, con `/` en las rutas. */
            comandos: llamadas
              .filter(({ nombre }) => nombre !== 'node')
              .map(({ nombre, args }) => [nombre, ...args.map(normalizar)].join(' ')),
            lineasDeBloqueo: stderr
              .split(/\r?\n/)
              .filter((l) => l.startsWith('DEPLOY BLOQUEADO: ')),
            descripcion: `código ${codigo}\nstdout:\n${stdout}\nstderr:\n${stderr}`,
          });
        });
      });
    },
    /** Contenido de un archivo del repositorio temporal. */
    leer: (relativa) => fs.readFileSync(path.join(repo, relativa), 'utf8'),
    cerrar() {
      delete process.env.GIT_CONFIG_GLOBAL;
      fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

module.exports = { crearEntornoDeploy };
