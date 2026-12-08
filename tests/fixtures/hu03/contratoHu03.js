'use strict';

/**
 * Nombres y valores tomados textualmente de `contratos/CONTRATO-HU-03.md` (v3, Aprobado) y de
 * `openapi.yaml` 0.2.0. Las pruebas comparan contra estos valores; no se ajustan al código.
 */

// Rutas
const RUTA_PRODUCTOS = '/v1/productos';
const RUTA_CATEGORIAS = '/v1/categorias';
const RUTA_WEB = '/buscar';

// Mensajes de la API
const MENSAJE_TERMINO = 'El término de búsqueda debe tener entre 2 y 100 caracteres.';
const MENSAJE_PAGINA = 'El parámetro page debe ser un entero mayor o igual que 1.';
const MENSAJE_NO_DISPONIBLE = 'Servicio no disponible.';

// Campos
const CAMPOS_PRODUCTO = Object.freeze([
  'id',
  'nombre',
  'marca',
  'tamano',
  'precioMin',
  'cantidadComercios',
]);
const CAMPOS_BUSQUEDA = Object.freeze(['productos', 'marcas', 'total', 'pagina', 'porPagina']);

// Variables (H)
const VARIABLES = Object.freeze({
  umbral: 'UMBRAL_BUSQUEDA',
  porPagina: 'RESULTADOS_POR_PAGINA',
});
const UMBRAL_INICIAL = '0.3';
const POR_PAGINA_INICIAL = '20';

// Plantilla (K, H4)
const PARAMETROS_SSM = Object.freeze({
  umbral: '/comparador/${Entorno}/UMBRAL_BUSQUEDA',
  porPagina: '/comparador/${Entorno}/RESULTADOS_POR_PAGINA',
  credencialesApi: '/comparador/${Entorno}/db/api',
  credencialesScraper: '/comparador/${Entorno}/db/scraper',
});
const PARAMETRO_CONCURRENCIA = 'ProductosReservedConcurrency';
const CONCURRENCIA_INICIAL = 10;

// Web (J)
const TEXTOS = Object.freeze({
  buscar: 'Buscar',
  marca: 'Marca',
  categoria: 'Categoría',
  todas: 'Todas',
  buscando: 'Buscando…',
  anterior: 'Anterior',
  siguiente: 'Siguiente',
  comparar: 'Comparar precios',
  inicial: 'Escribe un producto, marca o categoría para buscar.',
  minimo: 'Escribe al menos 2 caracteres para buscar.',
  error: 'No pudimos cargar los resultados. Inténtalo de nuevo.',
  encontrados: (total, termino) =>
    total === 1
      ? `1 producto encontrado para «${termino}»`
      : `${total} productos encontrados para «${termino}»`,
  sinResultados: (termino) =>
    `No encontramos productos para «${termino}». Prueba con otro nombre, marca o categoría.`,
  desde: (precio) => `Desde S/ ${precio}`,
  disponible: (n) => (n === 1 ? 'Disponible en 1 comercio' : `Disponible en ${n} comercios`),
  pagina: (n, total) => `Página ${n} de ${total}`,
});

module.exports = {
  RUTA_PRODUCTOS,
  RUTA_CATEGORIAS,
  RUTA_WEB,
  MENSAJE_TERMINO,
  MENSAJE_PAGINA,
  MENSAJE_NO_DISPONIBLE,
  CAMPOS_PRODUCTO,
  CAMPOS_BUSQUEDA,
  VARIABLES,
  UMBRAL_INICIAL,
  POR_PAGINA_INICIAL,
  PARAMETROS_SSM,
  PARAMETRO_CONCURRENCIA,
  CONCURRENCIA_INICIAL,
  TEXTOS,
};
