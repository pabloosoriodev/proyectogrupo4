'use strict';

/**
 * Contrato HU-03 v3, sección J: la página `/buscar`, con una API falsa en `VITE_API_URL` (nunca la
 * API real). Reemplaza al maquetado estático del Sprint 0 (DoD 18 a 20, `maquetadoBuscar.test.js`).
 *
 * Caja negra: se opera la página por sus rótulos y textos, sin depender de clases ni de nombres de
 * componentes.
 */

const { RUTA_PRODUCTOS, RUTA_WEB, TEXTOS } = require('../fixtures/hu03/contratoHu03');
const { puertoCerrado, HOST_LOCAL } = require('../fixtures/red');
const {
  abrirPagina,
  cerrarPagina,
  textoDe,
  textoPorNodos,
  esperarCondicion,
  esperar,
} = require('../helpers/paginaWeb');
const {
  iniciarApiBusquedaFalsa,
  producto,
  respuestaDeBusqueda,
  botonesConTexto,
  enlacesConTexto,
  selectorRotulado,
  opcionesDe,
  campoDeBusqueda,
  escribir,
  pulsar,
  pulsarEnter,
  elegir,
  tarjetas,
  esperarTextoVisible,
} = require('../helpers/paginaBuscar');

jest.setTimeout(30000);

const ESPERA_SIN_PETICIONES_MS = 800;
const CATEGORIAS = [
  { id: '1', nombre: 'Lácteos' },
  { id: '2', nombre: 'Abarrotes' },
];

describe('página /buscar de la web', () => {
  const VITE_API_URL_ORIGINAL = process.env.VITE_API_URL;
  let api;

  /** Abre `ruta` con una API falsa (o con la URL que se indique). */
  async function abrir(ruta = RUTA_WEB, opciones = {}) {
    api = await iniciarApiBusquedaFalsa({ categorias: CATEGORIAS, ...opciones });
    process.env.VITE_API_URL = opciones.urlDeApi ?? api.url;
    abrirPagina(ruta);
    await esperarCondicion(() => campoDeBusqueda() !== undefined);
  }

  async function buscar(termino) {
    escribir(campoDeBusqueda(), termino);
    pulsar(botonesConTexto(TEXTOS.buscar)[0]);
  }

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

  describe('[J1] estado inicial', () => {
    test('campo vacío, botón Buscar, selectores Marca y Categoría y el texto de ayuda; no llama a /v1/productos', async () => {
      await abrir();
      await esperar(ESPERA_SIN_PETICIONES_MS);

      expect(campoDeBusqueda().value).toBe('');
      expect(botonesConTexto(TEXTOS.buscar).length).toBeGreaterThanOrEqual(1);
      expect(selectorRotulado(TEXTOS.marca)).toBeDefined();
      expect(selectorRotulado(TEXTOS.categoria)).toBeDefined();
      expect(textoDe()).toContain(TEXTOS.inicial);
      expect(api.deProductos()).toEqual([]);
    });
  });

  test('[J2] al cargar llama a GET /v1/categorias y el selector Categoría muestra Todas más las categorías', async () => {
    await abrir();

    const lista = await esperarCondicion(
      () => opcionesDe(selectorRotulado(TEXTOS.categoria)).length === 3,
    );

    expect(lista).toBe(true);
    expect(api.deCategorias().length).toBeGreaterThanOrEqual(1);
    expect(opcionesDe(selectorRotulado(TEXTOS.categoria))).toEqual([
      TEXTOS.todas,
      'Lácteos',
      'Abarrotes',
    ]);
  });

  describe('[J3] búsqueda', () => {
    test('escribo "leche" y pulso Buscar → GET /v1/productos?q=leche y, mientras responde, "Buscando…"', async () => {
      let liberar;
      const espera = new Promise((resolver) => {
        liberar = resolver;
      });
      await abrir(RUTA_WEB, {
        productos: () => ({
          cuerpo: respuestaDeBusqueda({ productos: [producto()] }),
          esperar: espera,
        }),
      });

      await buscar('leche');

      expect(await esperarTextoVisible(TEXTOS.buscando)).toBe(true);
      liberar();
      expect(await esperarTextoVisible(TEXTOS.encontrados(1, 'leche'))).toBe(true);
      expect(api.deProductos()[0]).toMatchObject({
        ruta: RUTA_PRODUCTOS,
        consulta: { q: 'leche' },
      });
      expect(textoDe()).not.toContain(TEXTOS.buscando);
    });

    test('Enter en el campo también busca', async () => {
      await abrir(RUTA_WEB, {
        productos: () => ({ cuerpo: respuestaDeBusqueda({ productos: [producto()] }) }),
      });

      escribir(campoDeBusqueda(), 'leche');
      pulsarEnter(campoDeBusqueda());

      expect(await esperarCondicion(() => api.deProductos().length >= 1)).toBe(true);
      expect(api.deProductos()[0].consulta.q).toBe('leche');
    });
  });

  describe('[J4] aviso con un término vacío o de un carácter', () => {
    test.each([
      ['vacío', ''],
      ['de 1 carácter', 'a'],
    ])('término %s → no llama a /v1/productos y muestra el aviso', async (_caso, termino) => {
      await abrir();

      await buscar(termino);

      expect(await esperarTextoVisible(TEXTOS.minimo)).toBe(true);
      await esperar(ESPERA_SIN_PETICIONES_MS);
      expect(api.deProductos()).toEqual([]);
    });
  });

  describe('[J5, J14] resultados', () => {
    const doce = Array.from({ length: 12 }, (_, i) =>
      producto({
        id: String(i + 1),
        nombre: `Leche ${i + 1}`,
        marca: i === 0 ? null : 'Gloria',
        tamano: i === 1 ? null : '400 g',
        precioMin: i === 2 ? 12 : i === 3 ? 4.9 : 5.25,
        cantidadComercios: i === 4 ? 1 : 3,
      }),
    );

    beforeEach(async () => {
      await abrir(RUTA_WEB, {
        productos: () => ({ cuerpo: respuestaDeBusqueda({ productos: doce, marcas: ['Gloria'] }) }),
      });
      await buscar('leche');
      await esperarTextoVisible(TEXTOS.encontrados(12, 'leche'));
    });

    test('"12 productos encontrados para «leche»" y una tarjeta por producto', () => {
      expect(textoDe()).toContain(TEXTOS.encontrados(12, 'leche'));
      expect(tarjetas()).toHaveLength(12);
    });

    test('cada tarjeta: nombre, marca y tamaño si hay, "Desde S/ <2 decimales>" y la disponibilidad', () => {
      const lista = tarjetas().map((tarjeta) => textoPorNodos(tarjeta));

      expect(lista[2]).toContain('Leche 3');
      expect(lista[2]).toContain('Gloria');
      expect(lista[2]).toContain('400 g');
      expect(lista[2]).toContain(TEXTOS.desde('12.00'));
      expect(lista[3]).toContain(TEXTOS.desde('4.90'));
      expect(lista[5]).toContain(TEXTOS.desde('5.25'));
      expect(lista[2]).toContain(TEXTOS.disponible(3));
      expect(lista[4]).toContain(TEXTOS.disponible(1));
      expect(lista[4]).not.toContain('Disponible en 1 comercios');
    });

    test('sin marca o sin tamaño la tarjeta no muestra "null" ni "undefined"', () => {
      const lista = tarjetas().map((tarjeta) => textoPorNodos(tarjeta));

      expect(lista[0]).not.toMatch(/null|undefined/);
      expect(lista[1]).not.toMatch(/null|undefined/);
    });

    test('[J14] los precios van en soles con dos decimales, sin filtro de país ni de distancia', () => {
      const precios = textoDe().match(/S\/ [\d.,]+/g) || [];

      expect(precios.length).toBeGreaterThan(0);
      for (const precio of precios) expect(precio).toMatch(/^S\/ \d+\.\d{2}$/);
      expect(textoDe()).not.toMatch(/\bkm\b|País|Distancia/i);
    });

    test('[G1, J13] cada tarjeta muestra "Comparar precios" como un enlace a /productos/<id> (ya no es un botón sin acción)', () => {
      const enlaces = enlacesConTexto(TEXTOS.comparar);

      expect(enlaces).toHaveLength(12);
      expect(enlaces.map((enlace) => new URL(enlace.href, window.location.href).pathname)).toEqual(
        doce.map(({ id }) => `/productos/${id}`),
      );
      expect(
        botonesConTexto(TEXTOS.comparar).filter((boton) => boton.tagName === 'BUTTON'),
      ).toEqual([]);
    });
  });

  test('[J6] un resultado → "1 producto encontrado para «leche»"', async () => {
    await abrir(RUTA_WEB, {
      productos: () => ({ cuerpo: respuestaDeBusqueda({ productos: [producto()] }) }),
    });

    await buscar('leche');

    expect(await esperarTextoVisible(TEXTOS.encontrados(1, 'leche'))).toBe(true);
    expect(tarjetas()).toHaveLength(1);
  });

  test('[J7] sin resultados → mensaje con el término y ninguna tarjeta', async () => {
    await abrir(RUTA_WEB, { productos: () => ({ cuerpo: respuestaDeBusqueda() }) });

    await buscar('zzzzz');

    expect(await esperarTextoVisible(TEXTOS.sinResultados('zzzzz'))).toBe(true);
    expect(tarjetas()).toHaveLength(0);
  });

  describe('[J8, J9] filtros y marcas del selector', () => {
    const marcas = ['Gloria', 'Laive'];
    const productos = (consulta) => ({
      cuerpo: respuestaDeBusqueda({
        productos: [producto({ nombre: `Leche ${consulta.marca || 'sin filtro'}` })],
        marcas,
        total: 45,
        pagina: Number(consulta.page || 1),
      }),
    });

    beforeEach(async () => {
      await abrir(RUTA_WEB, { productos });
      await buscar('leche');
      await esperarTextoVisible('Leche sin filtro');
    });

    test('[J9] el selector Marca muestra Todas más las marcas de la respuesta', () => {
      expect(opcionesDe(selectorRotulado(TEXTOS.marca))).toEqual([TEXTOS.todas, ...marcas]);
    });

    test('[J8] elegir una marca vuelve a llamar con marca= y el término, y la lista de marcas no cambia', async () => {
      elegir(selectorRotulado(TEXTOS.marca), 'Gloria');

      expect(await esperarTextoVisible('Leche Gloria')).toBe(true);
      const ultima = api.deProductos().at(-1).consulta;
      expect(ultima).toMatchObject({ q: 'leche', marca: 'Gloria' });
      expect(opcionesDe(selectorRotulado(TEXTOS.marca))).toEqual([TEXTOS.todas, ...marcas]);
    });

    test('[J8] elegir una categoría vuelve a llamar con categoria= y el término, desde la página 1', async () => {
      await esperarCondicion(() => opcionesDe(selectorRotulado(TEXTOS.categoria)).length === 3);
      pulsar(botonesConTexto(TEXTOS.siguiente)[0]);
      await esperarTextoVisible(TEXTOS.pagina(2, 3));

      elegir(selectorRotulado(TEXTOS.categoria), 'Lácteos');

      await esperarCondicion(() => api.deProductos().at(-1).consulta.categoria === 'Lácteos');
      const ultima = api.deProductos().at(-1).consulta;
      expect(ultima).toMatchObject({ q: 'leche', categoria: 'Lácteos' });
      expect([undefined, '1']).toContain(ultima.page);
    });
  });

  describe('[J10] paginación', () => {
    const productos = (consulta) => ({
      cuerpo: respuestaDeBusqueda({
        productos: [producto()],
        total: 45,
        pagina: Number(consulta.page || 1),
        porPagina: 20,
      }),
    });

    test('Anterior y Siguiente, "Página <n> de <total>", y se deshabilitan en los extremos', async () => {
      await abrir(RUTA_WEB, { productos });
      await buscar('leche');
      await esperarTextoVisible(TEXTOS.pagina(1, 3));

      const [anterior] = botonesConTexto(TEXTOS.anterior);
      expect(anterior.disabled).toBe(true);
      expect(botonesConTexto(TEXTOS.siguiente)[0].disabled).toBe(false);

      pulsar(botonesConTexto(TEXTOS.siguiente)[0]);
      expect(await esperarTextoVisible(TEXTOS.pagina(2, 3))).toBe(true);
      expect(api.deProductos().at(-1).consulta).toMatchObject({ q: 'leche', page: '2' });
      expect(botonesConTexto(TEXTOS.anterior)[0].disabled).toBe(false);

      pulsar(botonesConTexto(TEXTOS.siguiente)[0]);
      expect(await esperarTextoVisible(TEXTOS.pagina(3, 3))).toBe(true);
      expect(botonesConTexto(TEXTOS.siguiente)[0].disabled).toBe(true);
    });
  });

  describe('[J11] error', () => {
    test('la API responde 500 → mensaje de error y la página sigue entera', async () => {
      await abrir(RUTA_WEB, {
        productos: () => ({ status: 500, cuerpo: { message: 'Servicio no disponible.' } }),
      });

      await buscar('leche');

      expect(await esperarTextoVisible(TEXTOS.error)).toBe(true);
      expect(campoDeBusqueda()).toBeDefined();
      expect(botonesConTexto(TEXTOS.buscar).length).toBeGreaterThanOrEqual(1);
      expect(tarjetas()).toHaveLength(0);
    });

    test('no se puede conectar con la API → mensaje de error y la página sigue entera', async () => {
      const puerto = await puertoCerrado();
      await abrir(RUTA_WEB, { urlDeApi: `http://${HOST_LOCAL}:${puerto}` });

      await buscar('leche');

      expect(await esperarTextoVisible(TEXTOS.error)).toBe(true);
      expect(campoDeBusqueda()).toBeDefined();
    });
  });

  describe('[J12] URL', () => {
    const productos = () => ({
      cuerpo: respuestaDeBusqueda({ productos: [producto()], marcas: ['Gloria'], total: 45 }),
    });

    test('tras buscar, la URL es /buscar?q=<término> (solo los parámetros con valor)', async () => {
      await abrir(RUTA_WEB, { productos });

      await buscar('leche');
      await esperarTextoVisible(TEXTOS.encontrados(1, 'leche'));

      const url = new URL(window.location.href);
      expect(url.pathname).toBe(RUTA_WEB);
      expect(url.searchParams.get('q')).toBe('leche');
      expect([...url.searchParams.keys()].filter((clave) => !url.searchParams.get(clave))).toEqual(
        [],
      );
      expect(url.searchParams.has('marca')).toBe(false);
      expect(url.searchParams.has('categoria')).toBe(false);
    });

    test('abrir /buscar?q=leche&marca=Gloria&page=2 repite la búsqueda con esos parámetros', async () => {
      await abrir(`${RUTA_WEB}?q=leche&marca=Gloria&page=2`, { productos });

      expect(await esperarCondicion(() => api.deProductos().length >= 1)).toBe(true);
      expect(api.deProductos()[0].consulta).toMatchObject({
        q: 'leche',
        marca: 'Gloria',
        page: '2',
      });
      expect(campoDeBusqueda().value).toBe('leche');
    });
  });
});
