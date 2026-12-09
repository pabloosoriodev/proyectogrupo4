// Cliente de GET /v1/productos/{id}/precios (HU-04). La URL base llega por VITE_API_URL
// (ADR-0008, aclaración 12).

function getApiBaseUrl() {
  return (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
}

/** Los precios del producto; `null` si no existe (404); lanza un error ante cualquier otro fallo. */
export async function obtenerPrecios(id) {
  const respuesta = await fetch(
    `${getApiBaseUrl()}/v1/productos/${encodeURIComponent(id)}/precios`,
  );
  if (respuesta.status === 404) {
    return null;
  }
  if (respuesta.ok === false || respuesta.status >= 400) {
    throw new Error(`La API respondió ${respuesta.status} al pedir los precios`);
  }
  return respuesta.json();
}
