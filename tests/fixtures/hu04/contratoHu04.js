'use strict';

/**
 * Nombres y valores tomados textualmente de `contratos/CONTRATO-HU-04.md` (v2, Aprobado) y de
 * `openapi.yaml` 0.3.0. Las pruebas comparan contra estos valores; no se ajustan al código.
 */

const RUTA_PRECIOS_OPENAPI = '/v1/productos/{id}/precios';
const rutaPrecios = (id) => `/v1/productos/${id}/precios`;
const rutaWeb = (id) => `/productos/${id}`;

const MENSAJE_NO_ENCONTRADO = 'Producto no encontrado.';

const CAMPOS_RESPUESTA = Object.freeze(['producto', 'precios']);
const CAMPOS_PRODUCTO = Object.freeze(['id', 'nombre', 'marca', 'tamano']);
const CAMPOS_PRECIO = Object.freeze([
  'comercio',
  'precioRegular',
  'precioOferta',
  'precioComparacion',
  'url',
  'fechaCaptura',
  'actualizadoHoy',
]);

const VARIABLE_HORAS = 'HORAS_PRECIO_VIGENTE';
const HORAS_INICIAL = '24';
const PARAMETRO_HORAS = '/comparador/${Entorno}/HORAS_PRECIO_VIGENTE';

const CLASE_MAS_BARATO = 'precio--mas-barato';
const TEXTOS = Object.freeze({
  comparar: 'Comparar precios',
  cargando: 'Cargando precios…',
  volver: 'Volver a la búsqueda',
  masBarato: 'Más barato',
  noActualizado: 'No actualizado hoy',
  unSoloComercio: 'Este producto solo está en un comercio: no hay otros comercios para comparar.',
  noEncontrado: 'No encontramos este producto.',
  error: 'No pudimos cargar los precios. Inténtalo de nuevo.',
  fecha: (texto) => `Precio del ${texto}`,
  verEn: (comercio) => `Ver en ${comercio}`,
  precio: (numero) => `S/ ${numero}`,
});

module.exports = {
  RUTA_PRECIOS_OPENAPI,
  rutaPrecios,
  rutaWeb,
  MENSAJE_NO_ENCONTRADO,
  CAMPOS_RESPUESTA,
  CAMPOS_PRODUCTO,
  CAMPOS_PRECIO,
  VARIABLE_HORAS,
  HORAS_INICIAL,
  PARAMETRO_HORAS,
  CLASE_MAS_BARATO,
  TEXTOS,
};
