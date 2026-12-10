'use strict';

/**
 * Nombres y valores tomados textualmente de `contratos/CONTRATO-HU-02.md` (v5, Aprobado).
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
const CLAVE_PALABRAS_VACIAS = 'palabrasVacias'; // v5, decisión 31

// Valor inicial de `palabrasVacias` (sección D, v5).
const PALABRAS_VACIAS_INICIALES = Object.freeze([
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
  'con',
  'y',
  'en',
  'para',
  'al',
  'a',
]);

// Valores iniciales: ejemplo de la sección M y de la sección D (decisión 21; v5 suma
// `palabrasVacias`, decisión 31).
const CONFIG_INICIAL = Object.freeze({
  [CLAVE_MARCAS]: ['Coca Cola', 'Costeño', 'Gloria'],
  [CLAVE_GENERICOS]: ['gaseosa', 'gaseosas', 'bebida', 'bebidas'],
  [CLAVE_VARIANTES]: {
    azucar: [['zero', 'cero', 'sin azucar'], ['light']],
    tipo: [['entera'], ['descremada'], ['semidescremada'], ['deslactosada'], ['evaporada']],
    sabor: [['limon'], ['naranja'], ['fresa'], ['vainilla'], ['chocolate'], ['cherry']],
    presentacion: [['lata'], ['botella'], ['sachet'], ['caja'], ['bolsa']],
  },
  [CLAVE_PALABRAS_VACIAS]: PALABRAS_VACIAS_INICIALES,
});

const UNIDADES_BASE = Object.freeze(['ml', 'g', 'u']);

// Mensajes de log
const MENSAJE_AGRUPACION = 'Agrupación terminada';
const CAMPOS_LOG_AGRUPACION = Object.freeze([
  'comercio',
  'gruposCreados',
  'publicacionesAgrupadas',
]);

// Sección RG (v5, decisión 32)
const COMANDO_REAGRUPAR = 'db:reagrupar';
const MENSAJE_REAGRUPACION = 'Reagrupación terminada';
const CAMPOS_LOG_REAGRUPACION = Object.freeze([
  'publicacionesReagrupadas',
  'gruposCreados',
  'gruposEliminados',
]);

module.exports = {
  CLAVE_PALABRAS_VACIAS,
  PALABRAS_VACIAS_INICIALES,
  COMANDO_REAGRUPAR,
  MENSAJE_REAGRUPACION,
  CAMPOS_LOG_REAGRUPACION,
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
