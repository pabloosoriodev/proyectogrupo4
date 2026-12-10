// npm run db:reagrupar — rehace los grupos existentes con la regla v5 (contrato HU-02, sección RG,
// decisión 32). Se ejecuta a mano: no forma parte del build, del despliegue ni de ninguna Lambda
// (RG10). En un entorno de AWS lo ejecuta una persona con confirmación del humano (CLAUDE.md §11).
// Usa las mismas variables de base de datos que db:migrate, el JSON de COMERCIOS_CONFIG_PATH y
// UMBRAL_SIMILITUD. Toda la configuración se valida antes de conectarse (RG8: la base no cambia).
const shared = require('@proyectogrupo4/shared');
const { cargarComerciosDesdeArchivo } = require('../scraper/src/config/comercios');
const { crearAnalizador } = require('../scraper/src/agrupacion/normalizar');
const { reagrupar } = require('../scraper/src/agrupacion/reagrupar');

const MENSAJE_FINAL = 'Reagrupación terminada';

async function ejecutar({ logger = shared.logger } = {}) {
  let pool;
  try {
    const { umbralSimilitud } = shared.getAgrupacionLocalConfig();
    const configuracion = await cargarComerciosDesdeArchivo(shared.getComerciosConfigPath());
    const dbConfig = shared.getDbConfig();
    const analizador = crearAnalizador(configuracion.diccionarios);

    pool = shared.createPool(dbConfig, { maxConnections: 1 });
    const resumen = await reagrupar({ pool, analizador, umbral: umbralSimilitud });
    logger.info(MENSAJE_FINAL, resumen);
    return 0;
  } catch (error) {
    logger.error(error.message, { error: logger.serializeError(error) });
    return 1;
  } finally {
    if (pool) {
      try {
        await pool.end();
      } catch (error) {
        logger.warn('No se pudo cerrar la conexión a PostgreSQL', {
          error: logger.serializeError(error),
        });
      }
    }
  }
}

if (require.main === module) {
  ejecutar().then((codigo) => {
    process.exitCode = codigo;
  });
}

module.exports = { ejecutar, MENSAJE_FINAL };
