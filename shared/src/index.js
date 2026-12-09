const config = require('./config');
const logger = require('./logger');
const db = require('./db');
const credenciales = require('./credenciales');
const busqueda = require('./busqueda');
const texto = require('./texto');
const precios = require('./precios');

module.exports = {
  ...config,
  logger,
  ...db,
  ...credenciales,
  ...busqueda,
  ...texto,
  ...precios,
};
