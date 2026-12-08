import HealthPage from './pages/HealthPage.jsx';
import ProductPage from './pages/ProductPage.jsx';
import SearchPage from './pages/SearchPage.jsx';

const PAGES = {
  '/': HealthPage,
  '/buscar': SearchPage,
};

// /productos/<id>: página de comparación de precios de un producto (HU-04).
const PRODUCT_PATH = /^\/productos\/([^/]+)$/;

function normalizePath(pathname) {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

function renderPage(pathname) {
  const path = normalizePath(pathname);
  const product = PRODUCT_PATH.exec(path);
  if (product) {
    return <ProductPage id={decodeURIComponent(product[1])} />;
  }
  const Page = PAGES[path] ?? HealthPage;
  return <Page />;
}

export default function App({ pathname = window.location.pathname }) {
  return (
    <div className="app">
      <header className="app-header">
        <a className="brand" href="/">
          Comparador de precios
        </a>
        <nav>
          <a href="/buscar">Buscar productos</a>
        </nav>
      </header>
      <main className="app-main">{renderPage(pathname)}</main>
    </div>
  );
}
