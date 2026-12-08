const config = require('./config');
const logger = require('./logger');
const db = require('./db');
const dbCredentials = require('./dbCredentials');
const parameterStore = require('./parameterStore');

module.exports = {
  ...config,
  logger,
  ...db,
  ...dbCredentials,
  ...parameterStore,
};
