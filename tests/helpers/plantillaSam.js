'use strict';

/**
 * Lectura de `infra/template.yaml` con las etiquetas de CloudFormation (`!Ref`, `!Sub`, `!If`…),
 * sin llamar a AWS. Cada etiqueta se convierte en su forma larga (`{ Ref }`, `{ 'Fn::Sub' }`…), y
 * hay un evaluador mínimo de condiciones para ver qué recibe una propiedad según el valor de un
 * parámetro.
 */

const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const { RAIZ_REPO } = require('../fixtures/contrato');

const RUTA_PLANTILLA = path.join(RAIZ_REPO, 'infra', 'template.yaml');
const NO_VALUE = Symbol('AWS::NoValue');

const FUNCIONES = [
  'Sub',
  'GetAtt',
  'If',
  'Equals',
  'Not',
  'And',
  'Or',
  'Join',
  'Select',
  'Split',
  'FindInMap',
  'ImportValue',
  'Base64',
  'Cidr',
  'GetAZs',
  'Length',
  'ToJsonString',
  'Transform',
];

function clave(nombre) {
  return nombre === 'Ref' || nombre === 'Condition' ? nombre : `Fn::${nombre}`;
}

function etiquetas() {
  const todas = [];
  for (const nombre of ['Ref', 'Condition', ...FUNCIONES]) {
    todas.push({
      tag: `!${nombre}`,
      resolve: (texto) => ({
        [clave(nombre)]: nombre === 'GetAtt' ? texto.split(/\.(.+)/).filter(Boolean) : texto,
      }),
    });
    todas.push({
      tag: `!${nombre}`,
      collection: 'seq',
      resolve: (secuencia) => ({ [clave(nombre)]: secuencia.toJSON() }),
    });
    todas.push({
      tag: `!${nombre}`,
      collection: 'map',
      resolve: (mapa) => ({ [clave(nombre)]: mapa.toJSON() }),
    });
  }
  return todas;
}

/** Interpreta un texto YAML de CloudFormation. */
function interpretarPlantilla(texto) {
  return YAML.parse(texto, { customTags: etiquetas() });
}

let cache;
/** La plantilla del repositorio (`infra/template.yaml`), interpretada. */
function cargarPlantilla() {
  if (!cache) cache = interpretarPlantilla(fs.readFileSync(RUTA_PLANTILLA, 'utf8'));
  return cache;
}

const TIPOS_FUNCION = ['AWS::Serverless::Function', 'AWS::Lambda::Function'];

/** `[id, recurso]` de cada función Lambda de la plantilla. */
function funciones(plantilla = cargarPlantilla()) {
  return Object.entries(plantilla.Resources || {}).filter(([, recurso]) =>
    TIPOS_FUNCION.includes(recurso.Type),
  );
}

/** Variables de entorno de una función (las de `Globals.Function` y las propias). */
function entornoDe(recurso, plantilla = cargarPlantilla()) {
  const globales = plantilla.Globals?.Function?.Environment?.Variables || {};
  const propias = recurso.Properties?.Environment?.Variables || {};
  return { ...globales, ...propias };
}

/** ¿El valor contiene, en cualquier nivel, `{ Ref: nombre }`? */
function haceReferenciaA(valor, nombre) {
  if (Array.isArray(valor)) return valor.some((item) => haceReferenciaA(item, nombre));
  if (valor && typeof valor === 'object') {
    if (valor.Ref === nombre) return true;
    return Object.values(valor).some((item) => haceReferenciaA(item, nombre));
  }
  return false;
}

/**
 * Función cuya `ReservedConcurrentExecutions` usa el parámetro `nombre`. Devuelve `[id, recurso]`
 * (o `undefined`).
 */
function funcionConConcurrenciaDe(nombre, plantilla = cargarPlantilla()) {
  return funciones(plantilla).find(([, recurso]) =>
    haceReferenciaA(recurso.Properties?.ReservedConcurrentExecutions, nombre),
  );
}

/** Texto de una expresión de CloudFormation con `${Parametro}` en lugar de `Ref`. */
function comoTexto(valor) {
  if (typeof valor === 'string') return valor;
  if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor);
  if (valor && typeof valor === 'object') {
    if ('Ref' in valor) return `\${${valor.Ref}}`;
    if ('Fn::Sub' in valor) {
      const sub = valor['Fn::Sub'];
      return typeof sub === 'string' ? sub : String(sub[0]);
    }
    if ('Fn::Join' in valor) {
      const [separador, partes] = valor['Fn::Join'];
      return partes.map(comoTexto).join(separador);
    }
  }
  return JSON.stringify(valor);
}

/**
 * Evalúa una expresión de la plantilla con valores de parámetros. `NO_VALUE` es `AWS::NoValue`.
 * Soporta `Ref`, `Fn::If`, `Fn::Equals`, `Fn::Not`, `Fn::And`, `Fn::Or` y `Condition`.
 */
function evaluar(expresion, { plantilla = cargarPlantilla(), parametros = {} } = {}) {
  const valorDeParametro = (nombre) => {
    if (nombre in parametros) return parametros[nombre];
    return plantilla.Parameters?.[nombre]?.Default;
  };
  const ev = (nodo) => {
    if (Array.isArray(nodo)) return nodo.map(ev);
    if (!nodo || typeof nodo !== 'object') return nodo;
    if ('Ref' in nodo) {
      return nodo.Ref === 'AWS::NoValue' ? NO_VALUE : valorDeParametro(nodo.Ref);
    }
    if ('Condition' in nodo) return ev(plantilla.Conditions[nodo.Condition]);
    if ('Fn::If' in nodo) {
      const [condicion, siVerdadero, siFalso] = nodo['Fn::If'];
      const nombre = typeof condicion === 'string' ? { Condition: condicion } : condicion;
      return ev(nombre) ? ev(siVerdadero) : ev(siFalso);
    }
    if ('Fn::Equals' in nodo) {
      const [a, b] = nodo['Fn::Equals'].map(ev);
      return String(a) === String(b);
    }
    if ('Fn::Not' in nodo) return !ev(nodo['Fn::Not'][0]);
    if ('Fn::And' in nodo) return nodo['Fn::And'].every((parte) => ev(parte));
    if ('Fn::Or' in nodo) return nodo['Fn::Or'].some((parte) => ev(parte));
    return nodo;
  };
  return ev(expresion);
}

module.exports = {
  RUTA_PLANTILLA,
  NO_VALUE,
  interpretarPlantilla,
  cargarPlantilla,
  funciones,
  entornoDe,
  haceReferenciaA,
  funcionConConcurrenciaDe,
  comoTexto,
  evaluar,
};
