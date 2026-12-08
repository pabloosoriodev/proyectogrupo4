'use strict';

/**
 * Escenario del contrato HU-02: el de HU-01 (webs VTEX falsas, JSON de comercios, DLQ propia) más
 * `UMBRAL_SIMILITUD` y las claves opcionales `marcas`, `terminosGenericos` y `variantes` del JSON
 * de `COMERCIOS_CONFIG_PATH`. Ejecuta `npm run scrape:local`.
 */

const fs = require('fs');
const { COMERCIOS } = require('../fixtures/hu01/contratoHu01');
const { productoVtex } = require('../fixtures/hu01/productosVtex');
const {
  VARIABLE_UMBRAL,
  UMBRAL_INICIAL,
  CONFIG_INICIAL,
} = require('../fixtures/hu02/contratoHu02');
const { prepararEscenario } = require('./escenarioHu01');
const { describirEjecucion } = require('./scrapeLocal');
const { faltantesHu02, publicacionPorNombre } = require('./baseHu02');
const { BASE_DE_PRUEBAS } = require('../fixtures/hu01/contratoHu01');

/** Valor para una clave de configuración o para el umbral que se deja fuera. */
const OMITIR = Symbol('omitir');

const TERMINO = 'producto';
const SLUG_A = COMERCIOS.wong.slug;
const SLUG_B = COMERCIOS.plazaVea.slug;

let contadorLinks = 0;

/**
 * Producto VTEX de prueba. `marca` '' = `brand` vacío. Sin `link` se genera uno único.
 * @param {string} nombre
 * @param {string} [marca]
 * @param {object} [extra] campos de `productoVtex` (link, listPrice, price…)
 */
function prod(nombre, marca = '', extra = {}) {
  contadorLinks += 1;
  return productoVtex({
    nombre,
    marca,
    link: `/hu02-${contadorLinks}/p`,
    listPrice: 10,
    price: 10,
    ...extra,
  });
}

/** Catálogo de una web falsa: todos los productos bajo el único término de búsqueda. */
function catalogoDe(...productos) {
  return { [TERMINO]: productos };
}

/**
 * Corta la suite con un mensaje claro si `comparador_test` no existe o no tiene la migración de
 * HU-02: esas pruebas quedan NO EJECUTADAS (encargo, punto 5). El TESTER no crea tablas ni
 * extensiones.
 */
async function exigirBaseHu02() {
  let faltan;
  try {
    faltan = await faltantesHu02();
  } catch (error) {
    throw new Error(
      `NO EJECUTADA: no se pudo usar la base de pruebas ${BASE_DE_PRUEBAS} ` +
        `(${error.message || error.code || 'sin conexión'}). La crea y la migra el humano.`,
    );
  }
  if (faltan.length) {
    throw new Error(
      `NO EJECUTADA: a ${BASE_DE_PRUEBAS} le falta ${faltan.join(', ')} ` +
        '(la migración de HU-02 no está aplicada ahí).',
    );
  }
}

/**
 * @param {object} opciones
 * @param {Array<{clave: string, catalogo?: object, alBuscar?: Function}>} opciones.comercios
 * @param {string|number|symbol} [opciones.umbral] valor de UMBRAL_SIMILITUD, u `OMITIR`
 * @param {Record<string, *>} [opciones.config] claves del JSON (marcas, terminosGenericos,
 *   variantes) que reemplazan a los valores iniciales; `OMITIR` quita la clave
 */
async function prepararEscenarioHu02({
  comercios,
  busquedas = [TERMINO],
  umbral = UMBRAL_INICIAL,
  config = {},
  ...resto
}) {
  const base = await prepararEscenario({ comercios, busquedas, ...resto });

  const contenido = JSON.parse(fs.readFileSync(base.rutaConfig, 'utf8'));
  for (const [clave, valor] of Object.entries({ ...CONFIG_INICIAL, ...config })) {
    if (valor === OMITIR) delete contenido[clave];
    else contenido[clave] = valor;
  }
  fs.writeFileSync(base.rutaConfig, JSON.stringify(contenido, null, 2), 'utf8');

  const entornoUmbral = umbral === OMITIR ? {} : { [VARIABLE_UMBRAL]: String(umbral) };
  const quitarUmbral = umbral === OMITIR ? [VARIABLE_UMBRAL] : [];
  return {
    ...base,
    ejecutar: ({ entorno = {}, quitar = [] } = {}) =>
      base.ejecutar({
        entorno: { ...entornoUmbral, ...entorno },
        quitar: [...quitarUmbral, ...quitar],
      }),
  };
}

/** Ejecuta y exige código 0 (con la salida en el mensaje si falla). */
async function ejecutarBien(escenario, opciones) {
  const ejecucion = await escenario.ejecutar(opciones);
  expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).toMatchObject({
    codigo: 0,
  });
  return ejecucion;
}

/**
 * Contexto de una suite: abre escenarios y los cierra en `afterEach`.
 * Uso: `const ctx = contextoDeSuite(); afterEach(ctx.cerrarTodo);`
 */
function contextoDeSuite() {
  const abiertos = [];
  return {
    async preparar(opciones) {
      const escenario = await prepararEscenarioHu02(opciones);
      abiertos.push(escenario);
      return escenario;
    },
    async cerrarTodo() {
      while (abiertos.length) await abiertos.pop().cerrar();
    },
  };
}

/**
 * Dos productos en dos comercios distintos (Wong y Plaza Vea), una ejecución, y devuelve sus
 * publicaciones con los datos de su grupo.
 * @param {{nombre: string, marca?: string}} a
 * @param {{nombre: string, marca?: string}} b
 */
async function agruparPar(ctx, a, b, opciones = {}) {
  const escenario = await ctx.preparar({
    comercios: [
      { clave: 'wong', catalogo: catalogoDe(prod(a.nombre, a.marca ?? '')) },
      { clave: 'plazaVea', catalogo: catalogoDe(prod(b.nombre, b.marca ?? '')) },
    ],
    ...opciones,
  });
  const ejecucion = await ejecutarBien(escenario);
  return {
    escenario,
    ejecucion,
    a: await publicacionPorNombre(SLUG_A, a.nombre),
    b: await publicacionPorNombre(SLUG_B, b.nombre),
  };
}

/** Las dos publicaciones tienen grupo y es el mismo. */
function esperarMismoGrupo(a, b) {
  expect(a.grupo_id).not.toBeNull();
  expect(b.grupo_id).not.toBeNull();
  expect(String(a.grupo_id)).toBe(String(b.grupo_id));
}

/** Las dos publicaciones tienen grupo y son distintos. */
function esperarGruposDistintos(a, b) {
  expect(a.grupo_id).not.toBeNull();
  expect(b.grupo_id).not.toBeNull();
  expect(String(a.grupo_id)).not.toBe(String(b.grupo_id));
}

module.exports = {
  OMITIR,
  TERMINO,
  SLUG_A,
  SLUG_B,
  prod,
  catalogoDe,
  exigirBaseHu02,
  prepararEscenarioHu02,
  contextoDeSuite,
  ejecutarBien,
  agruparPar,
  esperarMismoGrupo,
  esperarGruposDistintos,
};
