'use strict';

/**
 * Nombres y valores tomados textualmente de `contratos/CONTRATO-HU-02.md` (v3, Aprobado).
 * Las pruebas comparan contra estos valores; no se ajustan al código.
 */

const TABLA_GRUPO = 'producto_grupo';
const COLUMNA_NOMBRE_NORMALIZADO = 'nombre_normalizado';
const EXTENSION_TRIGRAMAS = 'pg_trgm';

const VARIABLE_UMBRAL = 'UMBRAL_SIMILITUD';
const UMBRAL_INICIAL = '0.6';

// Claves opcionales del JSON de COMERCIOS_CONFIG_PATH (secciones M y D)
const CLAVE_MARCAS = 'marcas';
const CLAVE_GENERICOS = 'terminosGenericos';
const CLAVE_VARIANTES = 'variantes';

// Valores iniciales: ejemplo de la sección M y de la sección D (decisión 21).
const CONFIG_INICIAL = Object.freeze({
  [CLAVE_MARCAS]: ['Coca Cola', 'Costeño', 'Gloria'],
  [CLAVE_GENERICOS]: ['gaseosa', 'gaseosas', 'bebida', 'bebidas'],
  [CLAVE_VARIANTES]: {
    azucar: [['zero', 'cero', 'sin azucar'], ['light']],
    tipo: [['entera'], ['descremada'], ['semidescremada'], ['deslactosada'], ['evaporada']],
    sabor: [['limon'], ['naranja'], ['fresa'], ['vainilla'], ['chocolate'], ['cherry']],
    presentacion: [['lata'], ['botella'], ['sachet'], ['caja'], ['bolsa']],
  },
});

const UNIDADES_BASE = Object.freeze(['ml', 'g', 'u']);

// Mensajes de log
const MENSAJE_AGRUPACION = 'Agrupación terminada';
const CAMPOS_LOG_AGRUPACION = Object.freeze([
  'comercio',
  'gruposCreados',
  'publicacionesAgrupadas',
]);

module.exports = {
  TABLA_GRUPO,
  COLUMNA_NOMBRE_NORMALIZADO,
  EXTENSION_TRIGRAMAS,
  VARIABLE_UMBRAL,
  UMBRAL_INICIAL,
  CLAVE_MARCAS,
  CLAVE_GENERICOS,
  CLAVE_VARIANTES,
  CONFIG_INICIAL,
  UNIDADES_BASE,
  MENSAJE_AGRUPACION,
  CAMPOS_LOG_AGRUPACION,
};
