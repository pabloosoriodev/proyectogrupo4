'use strict';

/**
 * Lector mínimo de TOML para `infra/samconfig.toml`: tablas (`[a.b.c]`), cadenas (`"…"` y `'…'`),
 * booleanos, números y listas (también en varias líneas). Sin fechas ni tablas en línea.
 * No es un lector completo: alcanza para el formato de `sam deploy`.
 */

function partirPorComas(texto) {
  const partes = [];
  let actual = '';
  let comilla = null;
  for (let i = 0; i < texto.length; i += 1) {
    const caracter = texto[i];
    if (comilla) {
      actual += caracter;
      if (caracter === '\\' && comilla === '"') {
        i += 1;
        actual += texto[i];
      } else if (caracter === comilla) {
        comilla = null;
      }
    } else if (caracter === '"' || caracter === "'") {
      comilla = caracter;
      actual += caracter;
    } else if (caracter === ',') {
      partes.push(actual);
      actual = '';
    } else {
      actual += caracter;
    }
  }
  if (actual.trim()) partes.push(actual);
  return partes;
}

function quitarComentario(linea) {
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

function interpretarValor(texto) {
  const valor = texto.trim();
  if (valor.startsWith('[')) {
    const interior = valor.slice(1, valor.lastIndexOf(']'));
    return partirPorComas(interior)
      .map((parte) => parte.trim())
      .filter(Boolean)
      .map(interpretarValor);
  }
  if (valor.startsWith('"')) return JSON.parse(valor);
  if (valor.startsWith("'")) return valor.slice(1, -1);
  if (valor === 'true') return true;
  if (valor === 'false') return false;
  if (/^[+-]?\d+(\.\d+)?$/.test(valor)) return Number(valor);
  throw new Error(`Valor TOML no soportado: ${valor}`);
}

/** Cuenta corchetes abiertos fuera de comillas, para unir listas de varias líneas. */
function corchetesAbiertos(texto) {
  let comilla = null;
  let nivel = 0;
  for (let i = 0; i < texto.length; i += 1) {
    const caracter = texto[i];
    if (comilla) {
      if (caracter === '\\' && comilla === '"') i += 1;
      else if (caracter === comilla) comilla = null;
    } else if (caracter === '"' || caracter === "'") {
      comilla = caracter;
    } else if (caracter === '[') {
      nivel += 1;
    } else if (caracter === ']') {
      nivel -= 1;
    }
  }
  return nivel;
}

function interpretarToml(texto) {
  const raiz = {};
  let actual = raiz;
  const lineas = texto.split(/\r?\n/);
  for (let i = 0; i < lineas.length; i += 1) {
    let linea = quitarComentario(lineas[i]).trim();
    if (!linea) continue;
    const tabla = linea.match(/^\[([^[\]]+)\]$/);
    if (tabla) {
      actual = raiz;
      for (const parte of tabla[1].split('.').map((p) => p.trim().replace(/^"|"$/g, ''))) {
        actual[parte] = actual[parte] || {};
        actual = actual[parte];
      }
      continue;
    }
    const igual = linea.indexOf('=');
    if (igual < 0) throw new Error(`Línea TOML no soportada: ${linea}`);
    const nombre = linea.slice(0, igual).trim().replace(/^"|"$/g, '');
    let valor = linea.slice(igual + 1);
    while (corchetesAbiertos(valor) > 0 && i + 1 < lineas.length) {
      i += 1;
      linea = quitarComentario(lineas[i]).trim();
      valor += ` ${linea}`;
    }
    actual[nombre] = interpretarValor(valor);
  }
  return raiz;
}

/**
 * `parameter_overrides` de `sam deploy` como mapa. Admite la forma de texto (`A=1 B="x y"`) y la
 * de lista (`["A=1", "B=x y"]`).
 */
function parametrosDe(parameterOverrides) {
  const pares = Array.isArray(parameterOverrides)
    ? parameterOverrides
    : (parameterOverrides.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || []).map((par) => par);
  const mapa = {};
  for (const par of pares) {
    const igual = par.indexOf('=');
    if (igual < 0) throw new Error(`parameter_overrides: "${par}" no es Clave=Valor`);
    const nombre = par.slice(0, igual).trim();
    let valor = par.slice(igual + 1).trim();
    if (/^(['"]).*\1$/.test(valor)) valor = valor.slice(1, -1);
    mapa[nombre] = valor;
  }
  return mapa;
}

module.exports = { interpretarToml, parametrosDe };
