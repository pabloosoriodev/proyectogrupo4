'use strict';

/**
 * Lectura de `infra/samconfig.toml` (interfaz observable 2 de DEPLOY-01). El repo no tiene un
 * parser TOML (y `package.json` es del DEV), así que se lee el subconjunto que usa un
 * `samconfig.toml`: tablas `[a.b.c]`, comentarios `#`, y valores texto, booleano, número y listas
 * (también en varias líneas). Lo que no entiende lo informa como error, en vez de adivinar.
 */

const fs = require('fs');

/** Quita el comentario `#` de una línea, respetando las comillas. */
function sinComentario(linea) {
  let comilla = null;
  for (let i = 0; i < linea.length; i += 1) {
    const caracter = linea[i];
    if (comilla) {
      if (caracter === '\\' && comilla === '"') i += 1;
      else if (caracter === comilla) comilla = null;
    } else if (caracter === '"' || caracter === "'") {
      comilla = caracter;
    } else if (caracter === '#') {
      return linea.slice(0, i);
    }
  }
  return linea;
}

/** Corchetes abiertos sin cerrar (fuera de comillas). */
function balanceDeCorchetes(texto) {
  let balance = 0;
  let comilla = null;
  for (let i = 0; i < texto.length; i += 1) {
    const caracter = texto[i];
    if (comilla) {
      if (caracter === '\\' && comilla === '"') i += 1;
      else if (caracter === comilla) comilla = null;
    } else if (caracter === '"' || caracter === "'") comilla = caracter;
    else if (caracter === '[') balance += 1;
    else if (caracter === ']') balance -= 1;
  }
  return balance;
}

function leerValor(texto, numeroLinea) {
  const valor = texto.trim();
  if (/^".*"$/s.test(valor)) return JSON.parse(valor);
  if (/^'.*'$/s.test(valor)) return valor.slice(1, -1);
  if (valor === 'true') return true;
  if (valor === 'false') return false;
  if (/^[+-]?\d+(\.\d+)?$/.test(valor)) return Number(valor);
  if (valor.startsWith('[') && valor.endsWith(']')) {
    const elementos = [];
    let actual = '';
    let comilla = null;
    const interior = valor.slice(1, -1);
    for (let i = 0; i < interior.length; i += 1) {
      const caracter = interior[i];
      if (comilla) {
        actual += caracter;
        if (caracter === '\\' && comilla === '"') {
          actual += interior[i + 1];
          i += 1;
        } else if (caracter === comilla) comilla = null;
      } else if (caracter === '"' || caracter === "'") {
        comilla = caracter;
        actual += caracter;
      } else if (caracter === ',') {
        if (actual.trim()) elementos.push(leerValor(actual, numeroLinea));
        actual = '';
      } else actual += caracter;
    }
    if (actual.trim()) elementos.push(leerValor(actual, numeroLinea));
    return elementos;
  }
  throw new Error(`samconfig.toml, línea ${numeroLinea}: valor no reconocido: ${valor}`);
}

/** Parsea el texto TOML a un objeto anidado. */
function parsearToml(texto) {
  const raiz = {};
  let tabla = raiz;
  const lineas = texto.split(/\r?\n/);
  for (let i = 0; i < lineas.length; i += 1) {
    let linea = sinComentario(lineas[i]).trim();
    const numeroLinea = i + 1;
    if (!linea) continue;
    const encabezado = linea.match(/^\[([^[\]]+)\]$/);
    if (encabezado) {
      tabla = raiz;
      for (const parte of encabezado[1].split('.').map((p) => p.trim().replace(/^"(.*)"$/, '$1'))) {
        tabla[parte] = tabla[parte] || {};
        tabla = tabla[parte];
      }
      continue;
    }
    const asignacion = linea.match(/^("?[A-Za-z0-9_.-]+"?)\s*=\s*(.*)$/s);
    if (!asignacion)
      throw new Error(`samconfig.toml, línea ${numeroLinea}: no se entiende: ${linea}`);
    let valor = asignacion[2];
    // Listas en varias líneas: se juntan hasta cerrar el corchete.
    while (balanceDeCorchetes(valor) > 0 && i + 1 < lineas.length) {
      i += 1;
      valor += ` ${sinComentario(lineas[i]).trim()}`;
    }
    linea = asignacion[1].replace(/^"(.*)"$/, '$1');
    tabla[linea] = leerValor(valor, numeroLinea);
  }
  return raiz;
}

/**
 * Separa `parameter_overrides` en `{ Nombre: valor }`. Acepta el texto de SAM
 * (`A=1 B="dos palabras"`) o una lista (`["A=1", "B=dos palabras"]`).
 */
function leerOverrides(valor) {
  const pares = [];
  if (Array.isArray(valor)) pares.push(...valor.map(String));
  else if (typeof valor === 'string') {
    const regex = /([A-Za-z0-9]+)=("(?:[^"\\]|\\.)*"|'[^']*'|\S*)/g;
    let coincidencia;
    while ((coincidencia = regex.exec(valor)) !== null) pares.push(coincidencia[0]);
    const resto = valor.replace(regex, '').trim();
    if (resto) throw new Error(`parameter_overrides tiene texto que no es Nombre=valor: ${resto}`);
  } else if (valor !== undefined) {
    throw new Error(`parameter_overrides no es texto ni lista: ${JSON.stringify(valor)}`);
  }
  const resultado = {};
  for (const par of pares) {
    const posicion = par.indexOf('=');
    const nombre = par.slice(0, posicion).trim();
    let texto = par.slice(posicion + 1).trim();
    if (/^".*"$/.test(texto)) texto = JSON.parse(texto);
    else if (/^'.*'$/.test(texto)) texto = texto.slice(1, -1);
    if (nombre in resultado) throw new Error(`parameter_overrides repite ${nombre}`);
    resultado[nombre] = texto;
  }
  return resultado;
}

/**
 * Lo que `sam deploy --config-env <entorno>` usa: `[<entorno>.global.parameters]` pisado por
 * `[<entorno>.deploy.parameters]`, más el texto del archivo y sus comentarios.
 */
function leerSamconfig(ruta, entorno) {
  const texto = fs.readFileSync(ruta, 'utf8');
  const toml = parsearToml(texto);
  const delEntorno = toml[entorno] || {};
  const parametros = {
    ...((delEntorno.global && delEntorno.global.parameters) || {}),
    ...((delEntorno.deploy && delEntorno.deploy.parameters) || {}),
  };
  const comentarios = texto
    .split(/\r?\n/)
    .map((linea) => {
      const posicion = linea.length - sinComentario(linea).length;
      return posicion > 0 ? linea.slice(linea.length - posicion) : '';
    })
    .filter(Boolean);
  return {
    texto,
    toml,
    parametros,
    overrides: leerOverrides(parametros.parameter_overrides),
    comentarios,
  };
}

module.exports = { parsearToml, leerOverrides, leerSamconfig };
