const config = require('./config');
const logger = require('./logger');
const db = require('./db');
const credenciales = require('./credenciales');

module.exports = {
  ...config,
  logger,
  ...db,
  ...credenciales,
};
