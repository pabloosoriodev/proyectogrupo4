// Lectura de Parameter Store (solo en AWS, ADR-0010): la misma que usan las credenciales de base.
const { readParameter } = require('@proyectogrupo4/shared');

async function leerParametro(nombre) {
  return readParameter(nombre);
}

module.exports = { leerParametro };
