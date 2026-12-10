// npm run db:check — comprueba que el PostgreSQL configurado en el entorno responde.
// npm run db:check -- --permisos — además verifica los permisos de la API y del scraper (SEC-06).
const { createClient, getDbConfig, logger } = require('@proyectogrupo4/shared');
const { findPermissionDeviations } = require('./verificarPermisos');

const PERMISSIONS_FLAG = '--permisos';

async function checkPermissions(client, database) {
  const { deviations, tableCount } = await findPermissionDeviations(client);
  for (const deviation of deviations) {
    const subject = deviation.tabla ? `la tabla ${deviation.tabla}` : 'el esquema public';
    const detail =
      deviation.tipo === 'de mas'
        ? `${deviation.usuario} tiene el permiso ${deviation.permiso} de mas sobre ${subject}`
        : `A ${deviation.usuario} le falta el permiso ${deviation.permiso} sobre ${subject}`;
    logger.error(`Permisos incorrectos: ${detail}`, { ...deviation, database });
  }
  if (deviations.length > 0) {
    process.exitCode = 1;
    return;
  }
  logger.info('Permisos correctos', { database, tablas: tableCount });
}

async function main() {
  let client;
  try {
    const dbConfig = getDbConfig();
    client = createClient(dbConfig);
    await client.connect();
    await client.query('SELECT 1');
    logger.info('Base de datos disponible', {
      host: dbConfig.host,
      port: dbConfig.port,
      database: dbConfig.database,
    });
    if (process.argv.includes(PERMISSIONS_FLAG)) {
      await checkPermissions(client, dbConfig.database);
    }
  } catch (error) {
    logger.error('Base de datos no disponible', { error: logger.serializeError(error) });
    process.exitCode = 1;
  } finally {
    if (client) {
      await client.end().catch(() => {});
    }
  }
}

main();
