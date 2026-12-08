// Página /buscar (HU-03): busca productos con GET /v1/productos, filtra por marca y categoría y
// pagina. Es pública (sin login). El estado de la búsqueda vive en la URL (?q=&marca=&categoria=&page=).
import { useEffect, useRef, useState } from 'react';
import { buscarProductos, crearParametros, listarCategorias } from '../api/catalogoClient.js';
import ProductCard from '../components/ProductCard.jsx';

const TERMINO_MINIMO = 2;

function leerUrl() {
  const parametros = new URLSearchParams(window.location.search);
  const page = Number(parametros.get('page'));
  return {
    q: parametros.get('q') ?? '',
    marca: parametros.get('marca') ?? '',
    categoria: parametros.get('categoria') ?? '',
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

function textoResultados(total, termino) {
  return total === 1
    ? `1 producto encontrado para «${termino}»`
    : `${total} productos encontrados para «${termino}»`;
}

export default function SearchPage() {
  const [texto, setTexto] = useState(() => leerUrl().q);
  const [marca, setMarca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [categorias, setCategorias] = useState([]);
  // inicial | aviso | cargando | ok | error
  const [estado, setEstado] = useState('inicial');
  const [resultado, setResultado] = useState(null);
  const [terminoBuscado, setTerminoBuscado] = useState('');
  const peticion = useRef(0);

  async function buscar(consulta, { actualizarUrl = true } = {}) {
    const termino = consulta.q.trim();
    if (termino.length < TERMINO_MINIMO) {
      // Crit. 8: con menos de 2 caracteres no se llama a la API.
      setEstado('aviso');
      return;
    }
    const numero = peticion.current + 1;
    peticion.current = numero;
    const parametros = crearParametros({ ...consulta, q: termino });
    if (actualizarUrl) {
      window.history.pushState(null, '', `/buscar?${parametros}`);
    }
    setTexto(termino);
    setMarca(consulta.marca);
    setCategoria(consulta.categoria);
    setTerminoBuscado(termino);
    setEstado('cargando');
    try {
      const datos = await buscarProductos({ ...consulta, q: termino });
      if (peticion.current === numero) {
        setResultado(datos);
        setEstado('ok');
      }
    } catch (error) {
      if (peticion.current === numero) {
        console.error(
          JSON.stringify({
            level: 'error',
            message: 'No se pudo consultar /v1/productos',
            error: String(error),
          }),
        );
        setEstado('error');
      }
    }
  }

  // Al abrir la página: categorías para el filtro y, si la URL trae un término, repite la búsqueda.
  useEffect(() => {
    let activo = true;
    listarCategorias().then((lista) => {
      if (activo) {
        setCategorias(lista);
      }
    });
    const inicial = leerUrl();
    if (inicial.q.trim() !== '') {
      // Fuera del cuerpo del efecto: la búsqueda actualiza el estado cuando responde.
      Promise.resolve().then(() => {
        if (activo) {
          buscar(inicial, { actualizarUrl: false });
        }
      });
    }
    return () => {
      activo = false;
    };
    // Solo al montar.
  }, []);

  function alBuscar(evento) {
    evento.preventDefault();
    const nuevoTermino = texto.trim();
    // Un término nuevo puede no tener la marca elegida: se reinicia; la categoría se conserva.
    const marcaVigente = nuevoTermino === terminoBuscado ? marca : '';
    buscar({ q: texto, marca: marcaVigente, categoria, page: 1 });
  }

  function alCambiarFiltro(cambio) {
    buscar({ q: terminoBuscado || texto, marca, categoria, page: 1, ...cambio });
  }

  function irAPagina(page) {
    buscar({ q: terminoBuscado, marca, categoria, page });
  }

  const marcas = resultado?.marcas ?? [];
  const opcionesMarca = marca && !marcas.includes(marca) ? [marca, ...marcas] : marcas;
  const porPagina = resultado?.porPagina ?? 0;
  const total = resultado?.total ?? 0;
  const paginas = porPagina > 0 ? Math.ceil(total / porPagina) : 1;
  const paginaActual = resultado?.pagina ?? 1;
  const productos = resultado?.productos ?? [];

  return (
    <section className="search">
      <h1>Buscar productos</h1>
      <form className="search-form" role="search" onSubmit={alBuscar}>
        <label className="visually-hidden" htmlFor="search-query">
          Producto, marca o categoría
        </label>
        <input
          id="search-query"
          type="search"
          value={texto}
          onChange={(evento) => setTexto(evento.target.value)}
          placeholder="Busca por nombre, marca o categoría"
        />
        <button type="submit" className="button button--primary">
          Buscar
        </button>
      </form>

      <div className="search-filters">
        <div className="field">
          <label htmlFor="filter-marca">Marca</label>
          <select
            id="filter-marca"
            value={marca}
            onChange={(evento) => alCambiarFiltro({ marca: evento.target.value })}
          >
            <option value="">Todas</option>
            {opcionesMarca.map((nombre) => (
              <option key={nombre} value={nombre}>
                {nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-categoria">Categoría</label>
          <select
            id="filter-categoria"
            value={categoria}
            onChange={(evento) => alCambiarFiltro({ categoria: evento.target.value })}
          >
            <option value="">Todas</option>
            {categorias.map((item) => (
              <option key={item.id} value={item.nombre}>
                {item.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="search-status" role="status" aria-live="polite">
        {estado === 'inicial' ? (
          <p className="search-message">Escribe un producto, marca o categoría para buscar.</p>
        ) : null}
        {estado === 'aviso' ? (
          <p className="search-message">Escribe al menos 2 caracteres para buscar.</p>
        ) : null}
        {estado === 'cargando' ? <p className="search-message">Buscando…</p> : null}
        {estado === 'error' ? (
          <p className="search-message search-message--error">
            No pudimos cargar los resultados. Inténtalo de nuevo.
          </p>
        ) : null}
        {estado === 'ok' && total > 0 ? (
          <p className="search-summary">{textoResultados(total, terminoBuscado)}</p>
        ) : null}
        {estado === 'ok' && productos.length === 0 && total === 0 ? (
          <p className="search-message">
            {`No encontramos productos para «${terminoBuscado}». Prueba con otro nombre, marca o categoría.`}
          </p>
        ) : null}
      </div>

      {estado === 'ok' && productos.length > 0 ? (
        <div className="results-grid">
          {productos.map((producto) => (
            <ProductCard key={producto.id} producto={producto} />
          ))}
        </div>
      ) : null}

      {estado === 'ok' && total > porPagina ? (
        <nav className="pagination" aria-label="Paginación">
          <button
            type="button"
            className="button button--secondary"
            disabled={paginaActual <= 1}
            onClick={() => irAPagina(paginaActual - 1)}
          >
            Anterior
          </button>
          <span className="pagination__text">{`Página ${paginaActual} de ${paginas}`}</span>
          <button
            type="button"
            className="button button--secondary"
            disabled={paginaActual >= paginas}
            onClick={() => irAPagina(paginaActual + 1)}
          >
            Siguiente
          </button>
        </nav>
      ) : null}
    </section>
  );
}
