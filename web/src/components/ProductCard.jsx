function formatPrice(value) {
  return `S/ ${Number(value).toFixed(2)}`;
}

export default function ProductCard({ producto }) {
  const comercios =
    producto.cantidadComercios === 1
      ? 'Disponible en 1 comercio'
      : `Disponible en ${producto.cantidadComercios} comercios`;
  return (
    <article className="product-card" aria-labelledby={`producto-${producto.id}`}>
      <h3 id={`producto-${producto.id}`} className="product-card__name">
        {producto.nombre}
      </h3>
      <p className="product-card__meta">
        {producto.marca ? <span className="product-card__brand">{producto.marca}</span> : null}
        {producto.tamano ? <span className="product-card__size">{producto.tamano}</span> : null}
      </p>
      <p className="product-card__price">{`Desde ${formatPrice(producto.precioMin)}`}</p>
      <p className="product-card__stores">{comercios}</p>
      {/* Sin acción hasta HU-04: la comparación por comercio llega con esa historia. */}
      <button type="button" className="button button--secondary">
        Comparar precios
      </button>
    </article>
  );
}
