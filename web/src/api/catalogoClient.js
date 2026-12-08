// Cliente de GET /v1/productos y GET /v1/categorias (HU-03). La URL base llega por VITE_API_URL
// (ADR-0008, aclaración 12).

function getApiBaseUrl() {
  return (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
}

async function pedirJson(ruta) {
  const respuesta = await fetch(`${getApiBaseUrl()}${ruta}`);
  if (respuesta.ok === false || respuesta.status >= 400) {
    throw new Error(`La API respondió ${respuesta.status} en ${ruta}`);
  }
  return respuesta.json();
}

/** Solo los parámetros con valor; `page` se omite en la página 1. */
export function crearParametros({ q, marca, categoria, page }) {
  const parametros = new URLSearchParams();
  parametros.set('q', q);
  if (marca) {
    parametros.set('marca', marca);
  }
  if (categoria) {
    parametros.set('categoria', categoria);
  }
  if (page && page > 1) {
    parametros.set('page', String(page));
  }
  return parametros;
}

export async function buscarProductos(consulta) {
  return pedirJson(`/v1/productos?${crearParametros(consulta)}`);
}

export async function listarCategorias() {
  try {
    const categorias = await pedirJson('/v1/categorias');
    return Array.isArray(categorias) ? categorias : [];
  } catch (error) {
    // Sin categorías la búsqueda sigue funcionando: el selector solo muestra "Todas".
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'No se pudo consultar /v1/categorias',
        error: String(error),
      }),
    );
    return [];
  }
}
