// Página /productos/<id> (HU-04): el precio del producto en cada comercio, del más barato al más
// caro. Es pública (sin login) y hace una sola llamada a GET /v1/productos/{id}/precios.
import { useEffect, useState } from 'react';
import { obtenerPrecios } from '../api/preciosClient.js';

// Hora oficial del sistema (PRD RN-5): la del Perú.
const ZONA_HORARIA = 'America/Lima';
const FORMATO_FECHA = new Intl.DateTimeFormat('es-PE', {
  timeZone: ZONA_HORARIA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function formatearFecha(iso) {
  const partes = Object.fromEntries(
    FORMATO_FECHA.formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  );
  return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute}`;
}

function formatearPrecio(valor) {
  return `S/ ${Number(valor).toFixed(2)}`;
}

// Solo http y https: la url viene de una web externa (un `javascript:` sería un riesgo).
function esEnlaceSeguro(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

function VolverALaBusqueda() {
  return (
    <a className="back-link" href="/buscar">
      Volver a la búsqueda
    </a>
  );
}

function FilaPrecio({ precio, destacado }) {
  const conOferta = precio.precioOferta !== null && precio.precioOferta !== undefined;
  return (
    <li className={destacado ? 'precio precio--mas-barato' : 'precio'}>
      <span className="precio__comercio">{precio.comercio}</span>
      {destacado ? <span className="precio__insignia">Más barato</span> : null}
      <span className="precio__valor">
        {conOferta
          ? formatearPrecio(precio.precioOferta)
          : formatearPrecio(precio.precioComparacion)}
        {conOferta ? (
          <del className="precio__regular">{formatearPrecio(precio.precioRegular)}</del>
        ) : null}
      </span>
      <span className="precio__fecha">{`Precio del ${formatearFecha(precio.fechaCaptura)}`}</span>
      {precio.actualizadoHoy ? null : <span className="precio__aviso">No actualizado hoy</span>}
      {esEnlaceSeguro(precio.url) ? (
        <a className="precio__enlace" href={precio.url} target="_blank" rel="noopener noreferrer">
          {`Ver en ${precio.comercio}`}
        </a>
      ) : null}
    </li>
  );
}

export default function ProductPage({ id }) {
  // cargando | ok | noEncontrado | error
  const [estado, setEstado] = useState('cargando');
  const [datos, setDatos] = useState(null);

  useEffect(() => {
    let activo = true;
    obtenerPrecios(id)
      .then((respuesta) => {
        if (!activo) {
          return;
        }
        if (respuesta === null) {
          setEstado('noEncontrado');
        } else {
          setDatos(respuesta);
          setEstado('ok');
        }
      })
      .catch((error) => {
        console.error(
          JSON.stringify({
            level: 'error',
            message: 'No se pudo consultar /v1/productos/{id}/precios',
            error: String(error),
          }),
        );
        if (activo) {
          setEstado('error');
        }
      });
    return () => {
      activo = false;
    };
  }, [id]);

  if (estado === 'cargando') {
    return (
      <section className="product-detail">
        <p role="status">Cargando precios…</p>
      </section>
    );
  }
  if (estado === 'noEncontrado') {
    return (
      <section className="product-detail">
        <p role="status">No encontramos este producto.</p>
        <VolverALaBusqueda />
      </section>
    );
  }
  if (estado === 'error') {
    return (
      <section className="product-detail">
        <p role="status" className="search-message--error">
          No pudimos cargar los precios. Inténtalo de nuevo.
        </p>
        <VolverALaBusqueda />
      </section>
    );
  }

  const { producto, precios } = datos;
  const masBajo = Math.min(...precios.map((precio) => precio.precioComparacion));
  // Con un solo comercio no hay con qué comparar; si dos empatan en el más bajo, se destacan los dos.
  const unSoloComercio = precios.length === 1;
  return (
    <section className="product-detail">
      <VolverALaBusqueda />
      <h1>{producto.nombre}</h1>
      <p className="product-detail__meta">
        {producto.marca ? <span className="product-card__brand">{producto.marca}</span> : null}
        {producto.tamano ? <span className="product-card__size">{producto.tamano}</span> : null}
      </p>
      {unSoloComercio ? (
        <p className="search-message">
          Este producto solo está en un comercio: no hay otros comercios para comparar.
        </p>
      ) : null}
      <ul className="precios">
        {precios.map((precio) => (
          <FilaPrecio
            key={precio.comercio}
            precio={precio}
            destacado={!unSoloComercio && precio.precioComparacion === masBajo}
          />
        ))}
      </ul>
    </section>
  );
}
