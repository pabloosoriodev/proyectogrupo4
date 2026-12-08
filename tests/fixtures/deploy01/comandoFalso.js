'use strict';

/**
 * Comando falso para las pruebas de los scripts de despliegue (secciones G y H): hace de `npm`,
 * `npx`, `sam`, `aws` y `node` en el `PATH`. Nunca llama a AWS. Registra cada invocación en
 * `FAKE_LOG` (JSON Lines) y responde según estas variables:
 *
 *  - `FAKE_FALLAR`      lista JSON de líneas de comando exactas que deben fallar (código 1);
 *  - `FAKE_CODIGO_SAM`  código de salida de `sam deploy`;
 *  - `FAKE_NODE`        lo que responde `node -v`;
 *  - `FAKE_SALIDAS`     objeto JSON con las salidas del stack para `describe-stacks`.
 *
 * Uso: `node comandoFalso.js <nombre> [argumentos…]` (lo invocan los envoltorios del `PATH`).
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const [, , nombre, ...argumentos] = process.argv;
const linea = [nombre, ...argumentos].join(' ');

function registrar() {
  if (!process.env.FAKE_LOG) return;
  fs.appendFileSync(
    process.env.FAKE_LOG,
    `${JSON.stringify({
      nombre,
      args: argumentos,
      cwd: process.cwd(),
      env: {
        AWS_PROFILE: process.env.AWS_PROFILE ?? null,
        VITE_API_URL: process.env.VITE_API_URL ?? null,
      },
    })}\n`,
  );
}

function salir(codigo, mensaje) {
  if (mensaje) process.stderr.write(`${mensaje}\n`);
  process.exit(codigo);
}

function valorDeOpcion(opcion) {
  const posicion = argumentos.indexOf(opcion);
  return posicion >= 0 ? argumentos[posicion + 1] : undefined;
}

/** Respuesta de `aws cloudformation describe-stacks`, con los patrones de `--query` más comunes. */
function responderDescribeStacks() {
  const salidas = JSON.parse(process.env.FAKE_SALIDAS || '{}');
  const lista = Object.entries(salidas).map(([OutputKey, OutputValue]) => ({
    OutputKey,
    OutputValue,
  }));
  const consulta = valorDeOpcion('--query');
  const formato = valorDeOpcion('--output');
  let resultado = { Stacks: [{ StackName: valorDeOpcion('--stack-name'), Outputs: lista }] };
  if (consulta) {
    const clave = consulta.match(/OutputKey\s*==\s*['"`]([^'"`]+)['"`]/)?.[1];
    if (clave) resultado = salidas[clave] ?? null;
    else if (/Outputs/.test(consulta)) resultado = lista;
  }
  if (formato === 'text') {
    process.stdout.write(
      `${Array.isArray(resultado) ? resultado.map((o) => `${o.OutputKey}\t${o.OutputValue}`).join('\n') : (resultado ?? '')}\n`,
    );
  } else {
    process.stdout.write(`${JSON.stringify(resultado)}\n`);
  }
}

registrar();

if (nombre === 'node') {
  if (argumentos[0] === '-v' || argumentos[0] === '--version') {
    process.stdout.write(`${process.env.FAKE_NODE || 'v22.23.4'}\n`);
    process.exit(0);
  }
  const real = spawnSync(process.execPath, argumentos, { stdio: 'inherit' });
  process.exit(real.status === null ? 1 : real.status);
}

if (JSON.parse(process.env.FAKE_FALLAR || '[]').includes(linea)) {
  salir(1, `[falso] ${linea} falló`);
}

if (nombre === 'sam' && argumentos[0] === 'deploy') {
  process.exit(Number(process.env.FAKE_CODIGO_SAM || 0));
}

if (nombre === 'aws' && argumentos[0] === 'cloudformation' && argumentos[1] === 'describe-stacks') {
  responderDescribeStacks();
  process.exit(0);
}

if ((nombre === 'npm' || nombre === 'npx') && /\bbuild/.test(linea)) {
  // La compilación falsa deja la carpeta de la web como la deja una compilación real.
  fs.mkdirSync(path.join(process.cwd(), 'web', 'dist'), { recursive: true });
  fs.writeFileSync(path.join(process.cwd(), 'web', 'dist', 'index.html'), '<html></html>\n');
}

process.exit(0);
