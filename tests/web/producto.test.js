'use strict';

/**
 * Contrato HU-04 v2, sección G: la página `/productos/<id>`, con una API falsa en `VITE_API_URL`
 * (nunca la API real). G1 (el botón `Comparar precios` de `/buscar` pasa a ser un enlace) está en
 * `buscar.test.js`.
 *
 * Caja negra: se ve la página por su texto, sus enlaces y los elementos que el contrato nombra
 * (`<del>`, la clase `precio--mas-barato`), sin depender de otros nombres de clases ni de
 * componentes.
 */

const { rutaWeb, CLASE_MAS_BARATO, TEXTOS } = require('../fixtures/hu04/contratoHu04');
const { puertoCerrado, HOST_LOCAL } = require('../fixtures/red');
const {
  abrirPagina,
  cerrarPagina,
  textoDe,
  textoPorNodos,
  esperar,
  esperarCondicion,
} = require('../helpers/paginaWeb');
const { iniciarApiBusquedaFalsa, enlacesConTexto } = require('../helpers/paginaBuscar');

jest.setTimeout(30000);

const ESPERA_PETICIONES_MS = 800;
const PRODUCTO = {
  id: '130',
  nombre: 'Leche Gloria Entera Lata 400 g',
  marca: 'Gloria',
  tamano: '400 g',
};

function precio(sobrescribir = {}) {
  return {
    comercio: 'Wong',
    precioRegular: 5.5,
    precioOferta: null,
    precioComparacion: 5.5,
    url: 'https://www.wong.pe/leche-gloria/p',
    fechaCaptura: '2026-12-08T09:05:00.000Z',
    actualizadoHoy: true,
    ...sobrescribir,
  };
}

const TRES = [
  precio({
    comercio: 'Plaza Vea',
    precioRegular: 5.9,
    precioOferta: 4.9,
    precioComparacion: 4.9,
    url: 'https://www.plazavea.com.pe/leche-gloria/p',
  }),
  precio({ comercio: 'Wong', actualizadoHoy: false }),
  precio({
    comercio: 'Metro',
    precioRegular: 6.2,
    precioComparacion: 6.2,
    url: 'https://www.metro.pe/leche-gloria/p',
  }),
];

describe('página /productos/<id> de la web', () => {
  const VITE_API_URL_ORIGINAL = process.env.VITE_API_URL;
  let api;

  /** Abre `/productos/130` con una API falsa que responde `respuesta(id)`. */
  async function abrir(respuesta, { urlDeApi, ruta = rutaWeb('130'), sinStrictMode = false } = {}) {
    api = await iniciarApiBusquedaFalsa({ precios: respuesta });
    process.env.VITE_API_URL = urlDeApi ?? api.url;
    abrirPagina(ruta, { sinStrictMode });
  }

  const conPrecios =
    (precios, producto = PRODUCTO) =>
    () => ({ cuerpo: { producto, precios } });

  /** Fila de un comercio: el contenedor más grande que nombra solo a ese comercio y un precio. */
  function filaDe(comercio, todos) {
    const otros = todos.filter((nombre) => nombre !== comercio);
    const candidatos = [...document.body.querySelectorAll('*')].filter((nodo) => {
      const texto = textoPorNodos(nodo);
      return (
        texto.includes(comercio) && texto.includes('S/') && !otros.some((o) => texto.includes(o))
      );
    });
    return candidatos.find(
      (nodo) => !candidatos.some((otro) => otro !== nodo && otro.contains(nodo)),
    );
  }

  const nombresDe = (precios) => precios.map(({ comercio }) => comercio);

  afterEach(async () => {
    cerrarPagina();
    if (api) await api.cerrar();
    api = undefined;
    window.history.pushState({}, '', '/');
  });

  afterAll(() => {
    if (VITE_API_URL_ORIGINAL === undefined) delete process.env.VITE_API_URL;
    else process.env.VITE_API_URL = VITE_API_URL_ORIGINAL;
  });

  test('[G2] mientras responde la API muestra "Cargando precios…"', async () => {
    let liberar;
    const espera = new Promise((resolver) => {
      liberar = resolver;
    });
    await abrir(() => ({ cuerpo: { producto: PRODUCTO, precios: TRES }, esperar: espera }));

    expect(await esperarCondicion(() => textoDe().includes(TEXTOS.cargando))).toBe(true);
    liberar();
    expect(await esperarCondicion(() => textoDe().includes('Plaza Vea'))).toBe(true);
    expect(textoDe()).not.toContain(TEXTOS.cargando);
  });

  describe('con tres comercios', () => {
    beforeEach(async () => {
      await abrir(conPrecios(TRES));
      await esperarCondicion(() => textoDe().includes('Metro'));
    });

    test('[G3] el nombre como título, su marca y tamaño, y el enlace "Volver a la búsqueda" a /buscar', () => {
      const titulos = [...document.querySelectorAll('h1, h2')].map((nodo) => textoPorNodos(nodo));

      expect(titulos).toContain(PRODUCTO.nombre);
      expect(textoDe()).toContain('Gloria');
      expect(textoDe()).toContain('400 g');
      const volver = enlacesConTexto(TEXTOS.volver);
      expect(volver).toHaveLength(1);
      expect(new URL(volver[0].href, window.location.href).pathname).toBe('/buscar');
    });

    test('[G4] una fila por comercio, en el orden de la API, con su nombre y su precio', () => {
      const posiciones = nombresDe(TRES).map((nombre) => textoDe().indexOf(nombre));

      expect(posiciones.every((posicion) => posicion >= 0)).toBe(true);
      expect([...posiciones].sort((a, b) => a - b)).toEqual(posiciones);
      for (const comercio of nombresDe(TRES)) {
        const fila = filaDe(comercio, nombresDe(TRES));
        expect({ comercio, fila: Boolean(fila) }).toEqual({ comercio, fila: true });
        expect(textoPorNodos(fila)).toMatch(/S\/ \d+\.\d{2}/);
      }
    });

    test('[G5] con oferta: "S/ 4.90" y, al lado, "S/ 5.90" tachado (<del>)', () => {
      const fila = filaDe('Plaza Vea', nombresDe(TRES));

      const tachados = [...fila.querySelectorAll('del')].map((nodo) => textoPorNodos(nodo));
      expect(tachados).toEqual([TEXTOS.precio('5.90')]);
      expect(textoPorNodos(fila)).toContain(TEXTOS.precio('4.90'));
    });

    test('[G6] sin oferta: solo "S/ 5.50", sin tachado', () => {
      const fila = filaDe('Wong', nombresDe(TRES));

      expect(textoPorNodos(fila)).toContain(TEXTOS.precio('5.50'));
      expect(fila.querySelectorAll('del')).toHaveLength(0);
    });

    test('[G7] la fila más barata lleva la insignia "Más barato" y la clase precio--mas-barato; las otras no', () => {
      const destacadas = [...document.querySelectorAll(`.${CLASE_MAS_BARATO}`)];

      expect(destacadas).toHaveLength(1);
      expect(textoPorNodos(destacadas[0])).toContain('Plaza Vea');
      expect(textoPorNodos(destacadas[0])).toContain(TEXTOS.masBarato);
      expect(textoDe().split(TEXTOS.masBarato).length - 1).toBe(1);
    });

    test('[G8] "Precio del 08/12/2026 04:05" en la hora del Perú (UTC-5)', () => {
      expect(textoDe()).toContain(TEXTOS.fecha('08/12/2026 04:05'));
    });

    test('[G9] "No actualizado hoy" solo en la fila con actualizadoHoy = false', () => {
      expect(textoPorNodos(filaDe('Wong', nombresDe(TRES)))).toContain(TEXTOS.noActualizado);
      expect(textoPorNodos(filaDe('Plaza Vea', nombresDe(TRES)))).not.toContain(
        TEXTOS.noActualizado,
      );
      expect(textoPorNodos(filaDe('Metro', nombresDe(TRES)))).not.toContain(TEXTOS.noActualizado);
    });

    test('[G10] "Ver en <comercio>" enlaza a la url y abre en una pestaña nueva', () => {
      for (const { comercio, url } of TRES) {
        const enlaces = enlacesConTexto(TEXTOS.verEn(comercio));
        expect({ comercio, enlaces: enlaces.length }).toEqual({ comercio, enlaces: 1 });
        expect(enlaces[0].getAttribute('href')).toBe(url);
        expect(enlaces[0].getAttribute('target')).toBe('_blank');
        expect(enlaces[0].getAttribute('rel').split(/\s+/)).toEqual(
          expect.arrayContaining(['noopener', 'noreferrer']),
        );
      }
    });

    test('[G15] todos los precios van en soles con dos decimales', () => {
      const precios = textoDe().match(/S\/ [\d.,]+/g) || [];

      expect(precios).toEqual(expect.arrayContaining(['S/ 4.90', 'S/ 5.90', 'S/ 5.50', 'S/ 6.20']));
      for (const texto of precios) expect(texto).toMatch(/^S\/ \d+\.\d{2}$/);
    });
  });

  test('[G16] una sola llamada a /v1/productos/130/precios y ninguna a /v1/productos ni /v1/categorias (sin StrictMode, como el build real)', async () => {
    await abrir(conPrecios(TRES), { sinStrictMode: true });
    await esperarCondicion(() => textoDe().includes('Metro'));

    await esperar(ESPERA_PETICIONES_MS);

    expect(api.dePrecios()).toHaveLength(1);
    expect(api.dePrecios()[0].ruta).toBe('/v1/productos/130/precios');
    expect(api.deProductos()).toEqual([]);
    expect(api.deCategorias()).toEqual([]);
  });

  test('[G7] si dos comercios empatan en el más bajo, los dos se destacan', async () => {
    const empate = [
      precio({ comercio: 'Metro', precioComparacion: 4.9, precioRegular: 4.9 }),
      precio({ comercio: 'Wong', precioComparacion: 4.9, precioRegular: 4.9 }),
      precio({ comercio: 'Plaza Vea', precioComparacion: 6, precioRegular: 6 }),
    ];
    await abrir(conPrecios(empate));
    await esperarCondicion(() => textoDe().includes('Plaza Vea'));

    const destacadas = [...document.querySelectorAll(`.${CLASE_MAS_BARATO}`)].map((nodo) =>
      textoPorNodos(nodo),
    );

    expect(destacadas).toHaveLength(2);
    expect(destacadas.some((texto) => texto.includes('Metro'))).toBe(true);
    expect(destacadas.some((texto) => texto.includes('Wong'))).toBe(true);
    expect(destacadas.some((texto) => texto.includes('Plaza Vea'))).toBe(false);
  });

  test('[G8] una fecha cerca de la medianoche UTC se ve en la hora del Perú (09/12 03:30 UTC → 08/12 22:30)', async () => {
    await abrir(conPrecios([precio({ fechaCaptura: '2026-12-09T03:30:00.000Z' })]));

    expect(await esperarCondicion(() => textoDe().includes(TEXTOS.fecha('08/12/2026 22:30')))).toBe(
      true,
    );
  });

  describe('[G10] el enlace al comercio solo si la url es http o https', () => {
    test.each([['javascript:alert(1)'], ['ftp://www.wong.pe/leche'], ['/leche-gloria/p'], ['']])(
      'url "%s" → no se muestra el enlace',
      async (url) => {
        await abrir(
          conPrecios([
            precio({ url }),
            precio({ comercio: 'Metro', precioComparacion: 6, precioRegular: 6 }),
          ]),
        );
        await esperarCondicion(() => textoDe().includes('Metro'));

        expect(enlacesConTexto(TEXTOS.verEn('Wong'))).toHaveLength(0);
        expect(enlacesConTexto(TEXTOS.verEn('Metro'))).toHaveLength(1);
        expect(
          [...document.querySelectorAll('a[href]')].filter((enlace) =>
            /^javascript:/i.test(enlace.href),
          ),
        ).toEqual([]);
      },
    );

    test('url http:// → sí se muestra', async () => {
      await abrir(conPrecios([precio({ url: 'http://www.wong.pe/leche/p' })]));
      await esperarCondicion(() => textoDe().includes('Wong'));

      expect(enlacesConTexto(TEXTOS.verEn('Wong'))).toHaveLength(1);
    });
  });

  test('[G11] un solo comercio: su precio, sin insignia "Más barato" y con el aviso', async () => {
    await abrir(conPrecios([precio()]));

    expect(await esperarCondicion(() => textoDe().includes(TEXTOS.unSoloComercio))).toBe(true);
    expect(textoDe()).toContain(TEXTOS.precio('5.50'));
    expect(textoDe()).not.toContain(TEXTOS.masBarato);
    expect(document.querySelectorAll(`.${CLASE_MAS_BARATO}`)).toHaveLength(0);
  });

  test('[G11] con varios comercios no aparece el aviso de un solo comercio', async () => {
    await abrir(conPrecios(TRES));
    await esperarCondicion(() => textoDe().includes('Metro'));

    expect(textoDe()).not.toContain(TEXTOS.unSoloComercio);
  });

  test('[G12] la API responde 404 → "No encontramos este producto." y el enlace a la búsqueda', async () => {
    await abrir(() => ({ status: 404, cuerpo: { message: 'Producto no encontrado.' } }));

    expect(await esperarCondicion(() => textoDe().includes(TEXTOS.noEncontrado))).toBe(true);
    expect(enlacesConTexto(TEXTOS.volver)).toHaveLength(1);
    expect(textoDe()).not.toContain(TEXTOS.error);
  });

  describe('[G13] error', () => {
    test('la API responde 500 → mensaje de error y la página sigue entera', async () => {
      await abrir(() => ({ status: 500, cuerpo: { message: 'Servicio no disponible.' } }));

      expect(await esperarCondicion(() => textoDe().includes(TEXTOS.error))).toBe(true);
      expect(textoDe()).not.toContain(TEXTOS.noEncontrado);
    });

    test('no se puede conectar con la API → mensaje de error', async () => {
      const puerto = await puertoCerrado();
      await abrir(conPrecios(TRES), { urlDeApi: `http://${HOST_LOCAL}:${puerto}` });

      expect(await esperarCondicion(() => textoDe().includes(TEXTOS.error))).toBe(true);
    });
  });

  test('[G14] abrir /productos/130 escribiendo la URL carga la página y consulta la API', async () => {
    await abrir(conPrecios(TRES), { ruta: '/productos/130' });

    expect(await esperarCondicion(() => api.dePrecios().length >= 1)).toBe(true);
    expect(api.dePrecios()[0].ruta).toBe('/v1/productos/130/precios');
    expect(await esperarCondicion(() => textoDe().includes(PRODUCTO.nombre))).toBe(true);
  });

  test('[G14] con otro id consulta ese id', async () => {
    await abrir(conPrecios(TRES), { ruta: '/productos/777' });

    expect(await esperarCondicion(() => api.dePrecios().length >= 1)).toBe(true);
    expect(api.dePrecios()[0].ruta).toBe('/v1/productos/777/precios');
  });
});
