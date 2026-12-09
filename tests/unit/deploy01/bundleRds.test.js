'use strict';

/**
 * Contrato DEPLOY-01 v3.3, sección I: I1 (bundle de CA de RDS en el repo) e I9 (documentado en
 * `.env.example`). Solo leen las salidas que nombra el contrato; no importan código del DEV.
 */

const fs = require('fs');
const path = require('path');
const { X509Certificate } = require('crypto');
const { RAIZ_REPO } = require('../../fixtures/contrato');
const {
  RUTA_BUNDLE_RDS,
  VARIABLE_SSL,
  VARIABLE_CA_SSL,
  ARCHIVO_ENV_EJEMPLO,
} = require('../../fixtures/deploy01/contratoDeploy01');

const RUTA_ABSOLUTA_BUNDLE = path.join(RAIZ_REPO, RUTA_BUNDLE_RDS);
const BLOQUE_PEM = /-----BEGIN ([A-Z0-9 ]+)-----\r?\n([\s\S]*?)-----END \1-----/g;

function leerBundle() {
  if (!fs.existsSync(RUTA_ABSOLUTA_BUNDLE)) {
    throw new Error(`[I1] no existe ${RUTA_BUNDLE_RDS}`);
  }
  return fs.readFileSync(RUTA_ABSOLUTA_BUNDLE, 'utf8');
}

describe(`[I1] ${RUTA_BUNDLE_RDS}`, () => {
  test('existe y no está vacío', () => {
    expect(fs.existsSync(RUTA_ABSOLUTA_BUNDLE)).toBe(true);
    expect(leerBundle().trim().length).toBeGreaterThan(0);
  });

  test('contiene solo bloques -----BEGIN CERTIFICATE----- (fuera de los bloques, nada)', () => {
    const texto = leerBundle();
    const tipos = [...texto.matchAll(BLOQUE_PEM)].map((bloque) => bloque[1]);
    const fueraDeLosBloques = texto.replace(BLOQUE_PEM, '').trim();

    expect(tipos.length).toBeGreaterThan(0);
    expect(tipos).toEqual(tipos.map(() => 'CERTIFICATE'));
    expect(fueraDeLosBloques).toBe('');
  });

  test('ninguna clave privada', () => {
    expect(leerBundle()).not.toMatch(/PRIVATE KEY/);
  });

  test('cada bloque es un certificado X.509 válido de una CA de Amazon RDS (decisión 20)', () => {
    const bloques = [...leerBundle().matchAll(BLOQUE_PEM)].map((bloque) => bloque[0]);
    const certificados = bloques.map((bloque) => new X509Certificate(bloque));

    expect(certificados.length).toBeGreaterThan(0);
    expect(
      certificados
        .filter((certificado) => !certificado.ca || !/Amazon RDS/.test(certificado.subject))
        .map((certificado) => certificado.subject),
    ).toEqual([]);
  });
});

describe(`[I9] ${ARCHIVO_ENV_EJEMPLO}`, () => {
  const rutaEjemplo = path.join(RAIZ_REPO, ARCHIVO_ENV_EJEMPLO);
  const texto = () => fs.readFileSync(rutaEjemplo, 'utf8');
  // La variable puede ir activa (`X=`) o comentada (`# X=`), porque DB_SSL_CA_PATH es opcional.
  const documenta = (variable) => new RegExp(`^[ \\t]*#?[ \\t]*${variable}[ \\t]*=`, 'm');

  test(`documenta ${VARIABLE_SSL}`, () => {
    expect(texto()).toMatch(documenta(VARIABLE_SSL));
  });

  test(`documenta ${VARIABLE_CA_SSL}`, () => {
    expect(texto()).toMatch(documenta(VARIABLE_CA_SSL));
  });
});
