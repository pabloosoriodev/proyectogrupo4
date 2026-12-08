// Lectura de Parameter Store (solo en AWS, ADR-0010): la implementación vive en shared.
const { leerParametro } = require('@proyectogrupo4/shared');

module.exports = { leerParametro };
