'use strict';

/**
 * Contrato HU-02 v5, caso RG10: `npm run db:reagrupar` nunca es automático. El comando no forma
 * parte del build, del despliegue ni de ninguna Lambda.
 *
 * Caja negra sobre las salidas observables: los scripts de `package.json`, la plantilla
 * `infra/template.yaml` y los archivos de `infra/` (sin los artefactos generados). Que en AWS lo
 * ejecute una persona con confirmación del humano es una regla de operación: no se prueba aquí.
 */

const fs = require('fs');
const path = require('path');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const { COMANDO_REAGRUPAR } = require('../../fixtures/hu02/contratoHu02');

const RUTA_PAQUETE = path.join(RAIZ_REPO, 'package.json');
const CARPETA_INFRA = path.join(RAIZ_REPO, 'infra');
const RUTA_PLANTILLA = path.join(CARPETA_INFRA, 'template.yaml');
// Artefactos generados por los builds: no son fuente de infraestructura.
const IGNORAR_EN_INFRA = new Set(['dist', '.aws-sam', 'node_modules']);

const scripts = () => JSON.parse(fs.readFileSync(RUTA_PAQUETE, 'utf8')).scripts || {};

/** Archivo que ejecuta el comando (por ejemplo `db/reagrupar.js`), tomado de su script. */
function archivoDelComando() {
  const script = scripts()[COMANDO_REAGRUPAR] || '';
  const coincidencia = script.match(/[\w./\\-]+\.(?:c|m)?js\b/);
  return coincidencia ? coincidencia[0].replace(/\\/g, '/').replace(/^\.\//, '') : null;
}

function archivosDe(carpeta) {
  return fs.readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    if (entrada.isDirectory()) {
      return IGNORAR_EN_INFRA.has(entrada.name) ? [] : archivosDe(path.join(carpeta, entrada.name));
    }
    return [path.join(carpeta, entrada.name)];
  });
}

/** Lo que delata al comando: su nombre npm, la ruta de su archivo o la palabra "reagrupar". */
function marcas() {
  return [COMANDO_REAGRUPAR, 'reagrupar', archivoDelComando()].filter(Boolean);
}

describe(`[RG10] npm run ${COMANDO_REAGRUPAR} nunca es automático`, () => {
  test(`existe el script ${COMANDO_REAGRUPAR} en package.json y ejecuta un archivo`, () => {
    expect(scripts()[COMANDO_REAGRUPAR]).toEqual(expect.any(String));
    expect(archivoDelComando()).not.toBeNull();
  });

  test('ningún otro script de package.json lo invoca (ni build ni deploy)', () => {
    const invocan = Object.entries(scripts())
      .filter(([nombre]) => nombre !== COMANDO_REAGRUPAR)
      .filter(([, comando]) =>
        marcas().some((marca) => comando.toLowerCase().includes(marca.toLowerCase())),
      )
      .map(([nombre, comando]) => `${nombre}: ${comando}`);

    expect(invocan).toEqual([]);
  });

  test('la plantilla SAM no lo nombra (no es el handler de ninguna Lambda)', () => {
    const plantilla = fs.readFileSync(RUTA_PLANTILLA, 'utf8').toLowerCase();

    expect(marcas().filter((marca) => plantilla.includes(marca.toLowerCase()))).toEqual([]);
  });

  test('ningún archivo de infra/ (scripts de build y despliegue) lo nombra', () => {
    const loNombran = archivosDe(CARPETA_INFRA)
      .filter((archivo) => {
        const texto = fs.readFileSync(archivo, 'utf8').toLowerCase();
        return marcas().some((marca) => texto.includes(marca.toLowerCase()));
      })
      .map((archivo) => path.relative(RAIZ_REPO, archivo));

    expect(loNombran).toEqual([]);
  });
});
