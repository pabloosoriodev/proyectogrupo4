// Lambda de HU-03: una función atiende GET /v1/productos y GET /v1/categorias (decisión 11).
const categorias = require('./categorias');
const precios = require('./precios');
const productos = require('./productos');

const RUTAS = {
  'GET /v1/productos': productos.handler,
  'GET /v1/categorias': categorias.handler,
  'GET /v1/productos/{id}/precios': precios.handler,
};

async function handler(event, context) {
  const ruta = RUTAS[event?.routeKey];
  if (!ruta) {
    // Mismo cuerpo que devuelve API Gateway para una ruta inexistente.
    return {
      statusCode: 404,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Not Found' }),
    };
  }
  return ruta(event, context);
}

module.exports = { handler };
