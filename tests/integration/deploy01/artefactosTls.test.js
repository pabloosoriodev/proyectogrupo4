'use strict';

/**
 * Contrato DEPLOY-01 v3.3, sección I, caso I8: el bundle de CA de RDS queda dentro de cada
 * artefacto empaquetado (o embebido en el código empaquetado) de `npm run build:api` y
 * `npm run build:scraper`.
 *
 * El contrato no fija dónde deja cada comando su artefacto, así que la prueba no lo supone: toma
 * una foto de los archivos del repo antes y después del comando y revisa, enteras, las carpetas
 * donde el comando creó o cambió archivos (los `.zip` se abren con `tar`). Cada certificado del bundle tiene que aparecer en lo
 * producido: como archivo, como texto PEM embebido (con saltos reales o `\n`) o con el bundle entero
 * en base64.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const { RUTA_BUNDLE_RDS, COMANDOS_BUILD_TLS } = require('../../fixtures/deploy01/contratoDeploy01');
const { ejecutarScript, describirEjecucion } = require('../../helpers/scrapeLocal');

jest.setTimeout(600000);

const IGNORAR_CARPETAS = new Set(['node_modules', '.git', 'tests', 'informes', 'dashboard']);
const BLOQUE_CERTIFICADO = /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g;

function fotoDeArchivos(carpeta = RAIZ_REPO, foto = new Map()) {
  for (const entrada of fs.readdirSync(carpeta, { withFileTypes: true })) {
    if (entrada.isDirectory()) {
      if (!IGNORAR_CARPETAS.has(entrada.name)) {
        fotoDeArchivos(path.join(carpeta, entrada.name), foto);
      }
    } else if (entrada.isFile()) {
      const ruta = path.join(carpeta, entrada.name);
      const { mtimeMs, size } = fs.statSync(ruta);
      foto.set(ruta, `${mtimeMs}:${size}`);
    }
  }
  return foto;
}

/**
 * Carpetas del artefacto: las carpetas donde el comando creó o cambió algún archivo. Se toma la
 * carpeta entera (no solo los archivos con fecha nueva) porque en Windows copiar un archivo conserva
 * su fecha de modificación: un `.pem` copiado sin cambios no aparecería como "cambiado".
 */
function carpetasDelArtefacto(antes, despues) {
  const cambiados = [...despues.keys()].filter((ruta) => antes.get(ruta) !== despues.get(ruta));
  const carpetas = [...new Set(cambiados.map((ruta) => path.dirname(ruta)))].sort();
  // Si una carpeta está dentro de otra, basta con la de afuera.
  return carpetas.filter(
    (carpeta) => !carpetas.some((otra) => otra !== carpeta && carpeta.startsWith(otra + path.sep)),
  );
}

/** Lista los archivos de `carpeta` (recursivo). */
function archivosDe(carpeta) {
  return fs.readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = path.join(carpeta, entrada.name);
    return entrada.isDirectory() ? archivosDe(ruta) : [ruta];
  });
}

/** Si hay `.zip`, los abre con `tar` en carpetas temporales y suma su contenido. */
function expandirZips(archivos, temporales) {
  const resultado = [];
  for (const archivo of archivos) {
    if (!archivo.toLowerCase().endsWith('.zip')) {
      resultado.push(archivo);
      continue;
    }
    const destino = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy01-i8-'));
    temporales.push(destino);
    // En Windows, el `tar` del sistema (bsdtar) abre .zip; el de Git Bash (GNU) no.
    const tar =
      process.platform === 'win32'
        ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
        : 'tar';
    const extraccion = spawnSync(tar, ['-xf', archivo, '-C', destino], { encoding: 'utf8' });
    if (extraccion.status !== 0) {
      throw new Error(`No se pudo abrir ${archivo} con tar: ${extraccion.stderr}`);
    }
    resultado.push(...archivosDe(destino));
  }
  return resultado;
}

/** Quita saltos de línea reales y escritos como `\n`/`\r`, espacios y comillas. */
function normalizar(texto) {
  return texto.replace(/\\[nr]/g, '').replace(/[\s"'`]/g, '');
}

describe(`[I8] el bundle ${RUTA_BUNDLE_RDS} queda dentro de cada artefacto`, () => {
  let cuerposDelBundle;
  let bundleEnBase64;
  const temporales = [];

  beforeAll(() => {
    const ruta = path.join(RAIZ_REPO, RUTA_BUNDLE_RDS);
    if (!fs.existsSync(ruta)) {
      throw new Error(`[I8] no existe ${RUTA_BUNDLE_RDS} (caso I1): no hay bundle que buscar`);
    }
    const texto = fs.readFileSync(ruta, 'utf8');
    cuerposDelBundle = [...texto.matchAll(BLOQUE_CERTIFICADO)].map((bloque) =>
      normalizar(bloque[1]),
    );
    bundleEnBase64 = Buffer.from(texto).toString('base64');
    if (!cuerposDelBundle.length) throw new Error(`[I8] ${RUTA_BUNDLE_RDS} no tiene certificados`);
  });

  afterAll(() => {
    for (const carpeta of temporales) fs.rmSync(carpeta, { recursive: true, force: true });
  });

  test.each(COMANDOS_BUILD_TLS)('npm run %s', async (comando) => {
    const antes = fotoDeArchivos();
    const ejecucion = await ejecutarScript(comando);
    expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).toMatchObject({
      codigo: 0,
    });

    const carpetas = carpetasDelArtefacto(antes, fotoDeArchivos());
    expect({ carpetas: carpetas.length > 0, comando }).toEqual({ carpetas: true, comando });
    // Las carpetas del artefacto nunca pueden ser la raíz del repo ni `infra/certs` (el origen).
    expect(carpetas).not.toContain(RAIZ_REPO);
    expect(carpetas).not.toContain(path.dirname(path.join(RAIZ_REPO, RUTA_BUNDLE_RDS)));
    const producidos = expandirZips(carpetas.flatMap(archivosDe), temporales);

    const contenidos = producidos.map((archivo) => fs.readFileSync(archivo).toString('latin1'));
    const normalizados = contenidos.map(normalizar);
    const bundleEntero = contenidos.some((texto) => texto.includes(bundleEnBase64));
    const faltan = bundleEntero
      ? []
      : cuerposDelBundle.filter((cuerpo) => !normalizados.some((texto) => texto.includes(cuerpo)));

    const informe = {
      certificadosQueFaltan: faltan.length,
      certificadosEnElBundle: cuerposDelBundle.length,
      carpetas: carpetas.map((carpeta) => path.relative(RAIZ_REPO, carpeta)),
      producidos: producidos.map((archivo) => path.relative(RAIZ_REPO, archivo)).slice(0, 50),
    };
    expect(informe).toEqual({ ...informe, certificadosQueFaltan: 0 });
  });
});
