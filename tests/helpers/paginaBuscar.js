'use strict';

/**
 * Ayudantes de las pruebas de la página `/buscar` (HU-03, sección J): una API falsa que responde
 * `GET /v1/productos` y `GET /v1/categorias` con lo que la prueba decide, y funciones para ver y
 * manejar la página por su texto y sus rótulos accesibles (sin depender de clases ni de nombres de
 * componentes).
 */

const http = require('http');
const { HOST_LOCAL } = require('../fixtures/red');
const { RUTA_PRODUCTOS, RUTA_CATEGORIAS, TEXTOS } = require('../fixtures/hu03/contratoHu03');
const { normalizar, esperarCondicion, textoDe } = require('./paginaWeb');

const CABECERAS_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

/**
 * API falsa de búsqueda.
 * @param {object} opciones
 * @param {(consulta: Record<string,string>) => ({status?: number, cuerpo?: *, esperar?: Promise<void>})}
 *   [opciones.productos] respuesta de `GET /v1/productos` (por defecto, 200 sin resultados)
 * @param {object[]} [opciones.categorias] cuerpo de `GET /v1/categorias`
 * @param {(id: string) => ({status?: number, cuerpo?: *, esperar?: Promise<void>})} [opciones.precios]
 *   respuesta de `GET /v1/productos/{id}/precios` (por defecto, 404)
 */
function iniciarApiBusquedaFalsa({ productos, categorias = [], precios } = {}) {
  const peticiones = [];
  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://api');
    const consulta = Object.fromEntries(url.searchParams);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CABECERAS_CORS).end();
      return;
    }
    peticiones.push({ metodo: req.method, ruta: url.pathname, consulta });
    const json = (status, cuerpo) => {
      res.writeHead(status, { ...CABECERAS_CORS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(cuerpo));
    };
    const deProducto = url.pathname.match(/^\/v1\/productos\/([^/]+)\/precios$/);
    if (deProducto) {
      const respuesta = precios
        ? precios(decodeURIComponent(deProducto[1]))
        : { status: 404, cuerpo: { message: 'Producto no encontrado.' } };
      if (respuesta.esperar) await respuesta.esperar;
      return json(respuesta.status ?? 200, respuesta.cuerpo);
    }
    if (url.pathname === RUTA_CATEGORIAS) return json(200, categorias);
    if (url.pathname === RUTA_PRODUCTOS) {
      const respuesta = productos
        ? productos(consulta)
        : { cuerpo: { productos: [], marcas: [], total: 0, pagina: 1, porPagina: 20 } };
      if (respuesta.esperar) await respuesta.esperar;
      return json(respuesta.status ?? 200, respuesta.cuerpo);
    }
    return json(404, { message: 'Not Found' });
  });
  return new Promise((resolve) => {
    servidor.listen(0, HOST_LOCAL, () => {
      resolve({
        url: `http://${HOST_LOCAL}:${servidor.address().port}`,
        peticiones,
        deProductos: () => peticiones.filter(({ ruta }) => ruta === RUTA_PRODUCTOS),
        deCategorias: () => peticiones.filter(({ ruta }) => ruta === RUTA_CATEGORIAS),
        dePrecios: () =>
          peticiones.filter(({ ruta }) => /^\/v1\/productos\/[^/]+\/precios$/.test(ruta)),
        cerrar: () => new Promise((fin) => servidor.close(() => fin())),
      });
    });
  });
}

/** Un producto de la API con los seis campos del contrato. */
function producto(sobrescribir = {}) {
  return {
    id: '1',
    nombre: 'Leche Gloria Entera Lata 400 g',
    marca: 'Gloria',
    tamano: '400 g',
    precioMin: 4.9,
    cantidadComercios: 3,
    ...sobrescribir,
  };
}

/** Cuerpo 200 de la búsqueda. */
function respuestaDeBusqueda({
  productos = [],
  marcas = [],
  total,
  pagina = 1,
  porPagina = 20,
} = {}) {
  return { productos, marcas, total: total ?? productos.length, pagina, porPagina };
}

const SELECTOR_BOTONES = 'button, [role="button"], input[type="button"], input[type="submit"]';
const SELECTOR_SELECTORES = 'select, [role="combobox"], [role="listbox"]';

function textoDeBoton(boton) {
  return normalizar(boton.tagName === 'INPUT' ? boton.value : boton.textContent);
}

function botonesConTexto(texto, raiz = document) {
  return [...raiz.querySelectorAll(SELECTOR_BOTONES)].filter(
    (boton) => textoDeBoton(boton) === texto,
  );
}

function textoDeRotulo(rotulo) {
  const copia = rotulo.cloneNode(true);
  copia.querySelectorAll('select, input, textarea, button').forEach((control) => control.remove());
  return normalizar(copia.textContent);
}

function nombreAccesible(control) {
  const ids = control.getAttribute('aria-labelledby');
  if (ids) {
    return normalizar(
      ids
        .split(/\s+/)
        .map((id) => document.getElementById(id))
        .filter(Boolean)
        .map((nodo) => nodo.textContent)
        .join(' '),
    );
  }
  if (control.getAttribute('aria-label')) return normalizar(control.getAttribute('aria-label'));
  return normalizar([...(control.labels || [])].map(textoDeRotulo).join(' '));
}

function selectorRotulado(rotulo) {
  return [...document.querySelectorAll(SELECTOR_SELECTORES)].find(
    (control) => nombreAccesible(control) === rotulo,
  );
}

/** Textos de las opciones de un selector, en orden. */
function opcionesDe(selector) {
  return [...selector.querySelectorAll('option')].map((opcion) => normalizar(opcion.textContent));
}

function campoDeBusqueda() {
  return [...document.querySelectorAll('input, [role="searchbox"]')].find(
    (campo) =>
      campo.getAttribute('role') === 'searchbox' ||
      ['', 'text', 'search'].includes(campo.type || ''),
  );
}

/** Escribe en un campo como lo haría el teclado (React escucha el evento `input`). */
function escribir(campo, valor) {
  const prototipo = Object.getPrototypeOf(campo);
  Object.getOwnPropertyDescriptor(prototipo, 'value').set.call(campo, valor);
  campo.dispatchEvent(new window.Event('input', { bubbles: true }));
}

function pulsar(boton) {
  boton.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
}

/** Enter en el campo: tecla y, si el navegador enviaría el formulario, su envío. */
function pulsarEnter(campo) {
  const opciones = { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true };
  const aceptada = campo.dispatchEvent(new window.KeyboardEvent('keydown', opciones));
  campo.dispatchEvent(new window.KeyboardEvent('keyup', opciones));
  if (aceptada && campo.form) campo.form.requestSubmit();
}

/** Elige en un selector la opción con ese texto. */
function elegir(selector, textoOpcion) {
  const opcion = [...selector.querySelectorAll('option')].find(
    (candidata) => normalizar(candidata.textContent) === textoOpcion,
  );
  if (!opcion) throw new Error(`El selector no tiene la opción "${textoOpcion}"`);
  selector.value = opcion.value;
  selector.dispatchEvent(new window.Event('change', { bubbles: true }));
}

/** Enlaces (`<a href>`) con ese texto. */
function enlacesConTexto(texto, raiz = document) {
  return [...raiz.querySelectorAll('a[href]')].filter(
    (enlace) => normalizar(enlace.textContent) === texto,
  );
}

/** Botones o enlaces con ese texto. */
function controlesConTexto(texto, raiz = document) {
  return [...botonesConTexto(texto, raiz), ...enlacesConTexto(texto, raiz)];
}

/**
 * Contenedor más grande alrededor de cada control `Comparar precios` (botón o enlace) que no
 * contiene el de otra tarjeta.
 */
function tarjetas() {
  return controlesConTexto(TEXTOS.comparar).map((control) => {
    let tarjeta = control;
    while (
      tarjeta.parentElement &&
      tarjeta.parentElement !== document.body &&
      controlesConTexto(TEXTOS.comparar, tarjeta.parentElement).length === 1
    ) {
      tarjeta = tarjeta.parentElement;
    }
    return tarjeta;
  });
}

const esperarTextoVisible = (texto, timeoutMs) =>
  esperarCondicion(() => textoDe().includes(texto), timeoutMs);

module.exports = {
  iniciarApiBusquedaFalsa,
  producto,
  respuestaDeBusqueda,
  botonesConTexto,
  enlacesConTexto,
  controlesConTexto,
  selectorRotulado,
  opcionesDe,
  campoDeBusqueda,
  escribir,
  pulsar,
  pulsarEnter,
  elegir,
  tarjetas,
  esperarTextoVisible,
};
