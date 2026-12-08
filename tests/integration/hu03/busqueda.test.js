'use strict';

/**
 * Contrato HU-03 v3, comportamientos A (validación), B (qué devuelve), C (filtros), D (cada
 * resultado), E (orden y paginación) y G3–G5 (CORS, otro método y contrato) sobre
 * `GET /v1/productos`, con la API local (`npm run dev:api`) y datos que el TESTER inserta en
 * `comparador_test`. B7 (tolerancia a errores) está en `configuracionHu03.test.js`.
 */

const {
  RUTA_PRODUCTOS,
  MENSAJE_TERMINO,
  MENSAJE_PAGINA,
  CAMPOS_PRODUCTO,
  CAMPOS_BUSQUEDA,
} = require('../../fixtures/hu03/contratoHu03');
const { ORIGEN_CORS_DE_PRUEBA } = require('../../fixtures/contrato');
const { erroresContraOpenapi } = require('../../helpers/esquemaOpenapi');
const { iniciarApiHu03, pedir } = require('../../helpers/apiHu03');
const { exigirBaseHu03, limpiarHu03, sembrar } = require('../../helpers/baseHu03');

jest.setTimeout(180000);

const q = (termino, extra = '') => `${RUTA_PRODUCTOS}?q=${termino}${extra}`;
const nombres = (respuesta) => respuesta.cuerpo.productos.map((producto) => producto.nombre);
const una = (...publicaciones) => publicaciones;
const wong = (regular, oferta = null, extra = {}) => ({
  comercio: 'wong',
  regular,
  oferta,
  ...extra,
});

describe('[HU-03] GET /v1/productos', () => {
  let api;

  beforeAll(async () => {
    await exigirBaseHu03();
    await limpiarHu03();
    api = await iniciarApiHu03();
  });
  afterAll(async () => {
    if (api) await api.detener();
    await limpiarHu03();
  });

  describe('[A] validación de la entrada', () => {
    const errorTermino = { message: MENSAJE_TERMINO };

    test.each([
      ['A1 sin q', RUTA_PRODUCTOS],
      ['A2 q vacío', `${RUTA_PRODUCTOS}?q=`],
      ['A2 solo espacios', `${RUTA_PRODUCTOS}?q=%20%20`],
      ['A3 un carácter', q('a')],
      ['A6 más de 100 caracteres', q('a'.repeat(101))],
      ['C5 filtro sin término', `${RUTA_PRODUCTOS}?marca=Gloria`],
    ])('[%s] → 400 con el mensaje del contrato', async (_caso, ruta) => {
      const respuesta = await pedir(ruta);

      expect(respuesta.status).toBe(400);
      expect(respuesta.cuerpo).toEqual(errorTermino);
      expect(erroresContraOpenapi(RUTA_PRODUCTOS, 400, respuesta.cuerpo)).toEqual([]);
    });

    test('[A6] 100 caracteres es válido; 100 después de recortar los espacios también', async () => {
      expect((await pedir(q('a'.repeat(100)))).status).toBe(200);
      expect((await pedir(q(`%20${'a'.repeat(100)}%20`))).status).toBe(200);
    });

    test('[A4] dos caracteres → 200 (el resultado puede ser vacío)', async () => {
      const respuesta = await pedir(q('le'));

      expect(respuesta.status).toBe(200);
      expect(Array.isArray(respuesta.cuerpo.productos)).toBe(true);
    });

    test.each(['0', '-1', 'abc', '1.5'])(
      '[A7] page=%s → 400 con el mensaje de page',
      async (page) => {
        const respuesta = await pedir(q('leche', `&page=${page}`));

        expect(respuesta.status).toBe(400);
        expect(respuesta.cuerpo).toEqual({ message: MENSAJE_PAGINA });
        expect(erroresContraOpenapi(RUTA_PRODUCTOS, 400, respuesta.cuerpo)).toEqual([]);
      },
    );
  });

  describe('[B] qué productos devuelve', () => {
    let ids;

    beforeAll(async () => {
      await limpiarHu03();
      ids = await sembrar({
        grupos: [
          {
            nombre: 'Leche Gloria Entera 400 g',
            marca: 'Gloria',
            categoria: 'Lácteos',
            publicaciones: una(wong(4.9)),
          },
          {
            nombre: 'Leche Laive 1 L',
            marca: 'Laive',
            categoria: 'Lácteos',
            publicaciones: una(wong(5.5)),
          },
          {
            nombre: 'Arroz Costeño 1 kg',
            marca: 'Costeño',
            categoria: 'Abarrotes',
            publicaciones: una(wong(4.2)),
          },
          {
            nombre: 'Azúcar Rubia 1 kg',
            marca: 'Cartavio',
            categoria: 'Abarrotes',
            publicaciones: una(wong(3.9)),
          },
          {
            nombre: 'Coca-Cola 1.5 L',
            marca: 'Coca Cola',
            categoria: 'Bebidas',
            publicaciones: una(wong(7.5)),
          },
          {
            nombre: 'Evaporada Entera Lata 400 g',
            marca: 'Gloria',
            categoria: 'Conservas',
            publicaciones: una(wong(4.1)),
          },
          {
            nombre: 'Yogurt Fresa 1 L',
            marca: 'Bonlé',
            categoria: 'Lácteos',
            publicaciones: una(wong(8.2)),
          },
        ],
      });
    });

    test('[B1] q=leche → los dos grupos de leche y no el de arroz', async () => {
      const respuesta = await pedir(q('leche'));

      expect(respuesta.status).toBe(200);
      expect(nombres(respuesta)).toEqual(
        expect.arrayContaining(['Leche Gloria Entera 400 g', 'Leche Laive 1 L']),
      );
      expect(nombres(respuesta)).not.toContain('Arroz Costeño 1 kg');
    });

    test.each([['azucar'], ['AZÚCAR'], ['aZúcar']])(
      '[B2] q=%s encuentra "Azúcar Rubia 1 kg" sin distinguir mayúsculas ni tildes',
      async (termino) => {
        expect(nombres(await pedir(q(encodeURIComponent(termino))))).toContain('Azúcar Rubia 1 kg');
      },
    );

    test('[B3] q=lech (palabra parcial) encuentra "Leche Gloria Entera 400 g"', async () => {
      expect(nombres(await pedir(q('lech')))).toContain('Leche Gloria Entera 400 g');
    });

    test('[B4] q=coca cola encuentra "Coca-Cola 1.5 L"', async () => {
      expect(nombres(await pedir(q('coca%20cola')))).toContain('Coca-Cola 1.5 L');
    });

    test('[B5] q=Gloria trae los grupos de la marca aunque su nombre no diga "gloria"', async () => {
      expect(nombres(await pedir(q('Gloria')))).toEqual(
        expect.arrayContaining(['Leche Gloria Entera 400 g', 'Evaporada Entera Lata 400 g']),
      );
    });

    test('[B6] q=lacteos trae los grupos de la categoría "Lácteos" aunque su nombre no la diga', async () => {
      expect(nombres(await pedir(q('lacteos')))).toEqual(
        expect.arrayContaining(['Yogurt Fresa 1 L', 'Leche Laive 1 L']),
      );
    });

    test('[B8] q=zzzzz → 200 con productos vacío y total 0', async () => {
      const respuesta = await pedir(q('zzzzz'));

      expect(respuesta.status).toBe(200);
      expect(respuesta.cuerpo).toMatchObject({ productos: [], total: 0 });
    });

    test("[B9] q=%_' → 200 sin error y los caracteres no actúan como comodines (no trae todo)", async () => {
      const respuesta = await pedir(q('%25_%27'));

      expect(respuesta.status).toBe(200);
      expect(erroresContraOpenapi(RUTA_PRODUCTOS, 200, respuesta.cuerpo)).toEqual([]);
      expect(respuesta.cuerpo.total).toBeLessThan(Object.keys(ids).length);
    });

    test('[B10] sin ninguna cabecera de autorización → 200', async () => {
      expect((await pedir(q('leche'))).status).toBe(200);
    });

    test('[A5] q=%20leche%20 da el mismo resultado que q=leche', async () => {
      const recortado = await pedir(q('%20leche%20'));
      const exacto = await pedir(q('leche'));

      expect(recortado.status).toBe(200);
      expect(recortado.cuerpo).toEqual(exacto.cuerpo);
    });

    test('[A8] sin page se responde la página 1', async () => {
      const respuesta = await pedir(q('leche'));

      expect(respuesta.cuerpo.pagina).toBe(1);
    });
  });

  describe('[C] filtros', () => {
    beforeAll(async () => {
      await limpiarHu03();
      await sembrar({
        grupos: [
          {
            nombre: 'Leche Gloria Entera 400 g',
            marca: 'Gloria',
            categoria: 'Lácteos',
            publicaciones: una(wong(4.9)),
          },
          {
            nombre: 'Leche Gloria Light 1 L',
            marca: 'Gloria',
            categoria: 'Lácteos',
            publicaciones: una(wong(5.9)),
          },
          {
            nombre: 'Leche Laive 1 L',
            marca: 'Laive',
            categoria: 'Lácteos',
            publicaciones: una(wong(5.5)),
          },
          {
            nombre: 'Leche de Almendras 1 L',
            marca: 'Gloria',
            categoria: 'Bebidas vegetales',
            publicaciones: una(wong(9.9)),
          },
        ],
      });
    });

    test('[C1] marca=Gloria, GLORIA y gloria dan lo mismo y solo traen esa marca', async () => {
      const a = await pedir(q('leche', '&marca=Gloria'));
      const b = await pedir(q('leche', '&marca=GLORIA'));
      const c = await pedir(q('leche', '&marca=gloria'));

      expect(nombres(a).sort()).toEqual(
        ['Leche Gloria Entera 400 g', 'Leche Gloria Light 1 L', 'Leche de Almendras 1 L'].sort(),
      );
      expect(nombres(b)).toEqual(nombres(a));
      expect(nombres(c)).toEqual(nombres(a));
    });

    test('[C2] categoria=Lácteos y categoria=lacteos dan lo mismo y solo traen esa categoría', async () => {
      const a = await pedir(q('leche', `&categoria=${encodeURIComponent('Lácteos')}`));
      const b = await pedir(q('leche', '&categoria=lacteos'));

      expect(nombres(a)).not.toContain('Leche de Almendras 1 L');
      expect(nombres(a)).toHaveLength(3);
      expect(nombres(b)).toEqual(nombres(a));
    });

    test('[C3] marca y categoría a la vez: solo los grupos que cumplen los dos', async () => {
      const respuesta = await pedir(
        q('leche', `&marca=Gloria&categoria=${encodeURIComponent('Lácteos')}`),
      );

      expect(nombres(respuesta).sort()).toEqual(
        ['Leche Gloria Entera 400 g', 'Leche Gloria Light 1 L'].sort(),
      );
    });

    test('[C4] marca=NoExiste → 200 con productos vacío', async () => {
      const respuesta = await pedir(q('leche', '&marca=NoExiste'));

      expect(respuesta.status).toBe(200);
      expect(respuesta.cuerpo.productos).toEqual([]);
    });

    test('[D10] marcas: de todas las coincidencias, sin aplicar el filtro marca y con q y categoria', async () => {
      const sinFiltro = await pedir(q('leche'));
      const conMarca = await pedir(q('leche', '&marca=Gloria'));
      const conCategoria = await pedir(q('leche', '&categoria=lacteos'));

      expect(sinFiltro.cuerpo.marcas).toEqual(['Gloria', 'Laive']);
      expect(conMarca.cuerpo.marcas).toEqual(['Gloria', 'Laive']);
      expect(conCategoria.cuerpo.marcas).toEqual(['Gloria', 'Laive']);
      const conOtraCategoria = await pedir(q('leche', '&categoria=bebidas%20vegetales'));
      expect(conOtraCategoria.cuerpo.marcas).toEqual(['Gloria']);
      expect((await pedir(q('zzzzz'))).cuerpo.marcas).toEqual([]);
    });
  });

  describe('[D] cada resultado', () => {
    let ids;

    beforeAll(async () => {
      await limpiarHu03();
      ids = await sembrar({
        comercios: [
          { slug: 'wong', nombre: 'Wong', activo: true },
          { slug: 'plaza-vea', nombre: 'Plaza Vea', activo: true },
          { slug: 'metro', nombre: 'Metro', activo: true },
          { slug: 'inactivo-prueba', nombre: 'Comercio inactivo', activo: false },
        ],
        grupos: [
          {
            nombre: 'Dprecio Leche',
            marca: 'Gloria',
            tamanoValor: 400,
            tamanoUnidad: 'g',
            publicaciones: una(
              { comercio: 'wong', regular: 6 },
              { comercio: 'plaza-vea', regular: 7, oferta: 5.5 },
            ),
          },
          {
            nombre: 'Dcomercios Arroz',
            marca: 'Costeño',
            tamanoValor: 1000,
            tamanoUnidad: 'g',
            publicaciones: una(
              { comercio: 'wong', regular: 5 },
              { comercio: 'plaza-vea', regular: 5.2 },
              { comercio: 'metro', regular: 4 },
            ),
          },
          {
            nombre: 'Dinactivo Mezcla',
            publicaciones: una(
              { comercio: 'wong', regular: 8 },
              { comercio: 'inactivo-prueba', regular: 3 },
            ),
          },
          {
            nombre: 'Dmismo Aceite',
            publicaciones: una({ comercio: 'wong', regular: 6 }, { comercio: 'wong', regular: 5 }),
          },
          {
            nombre: 'Dinactivo Solo',
            publicaciones: una({ comercio: 'inactivo-prueba', regular: 3 }),
          },
          { nombre: 'Dsinpublicaciones Fideo' },
          {
            nombre: 'Dantiguo Sal',
            publicaciones: una({ comercio: 'wong', regular: 2.5, horasAtras: 72 }),
          },
          {
            nombre: 'Dtamano A',
            tamanoValor: 1500,
            tamanoUnidad: 'ml',
            publicaciones: una(wong(1)),
          },
          {
            nombre: 'Dtamano B',
            tamanoValor: 1000,
            tamanoUnidad: 'g',
            publicaciones: una(wong(1)),
          },
          { nombre: 'Dtamano C', tamanoValor: 400, tamanoUnidad: 'g', publicaciones: una(wong(1)) },
          { nombre: 'Dtamano D', tamanoValor: 6, tamanoUnidad: 'u', publicaciones: una(wong(1)) },
          {
            nombre: 'Dtamano E',
            tamanoValor: 330,
            tamanoUnidad: 'ml',
            multiplo: 6,
            publicaciones: una(wong(1)),
          },
          { nombre: 'Dtamano F', publicaciones: una(wong(1)) },
          {
            nombre: 'Dtamano G',
            tamanoValor: 250,
            tamanoUnidad: 'ml',
            publicaciones: una(wong(1)),
          },
          {
            nombre: 'Dtamano H',
            tamanoValor: 2000,
            tamanoUnidad: 'ml',
            publicaciones: una(wong(1)),
          },
          { nombre: 'Dtamano I', tamanoValor: 500, tamanoUnidad: 'g', publicaciones: una(wong(1)) },
          {
            nombre: 'Dtamano J',
            tamanoValor: 1250,
            tamanoUnidad: 'g',
            publicaciones: una(wong(1)),
          },
        ],
      });
    });

    const buscar = async (termino) => (await pedir(q(encodeURIComponent(termino)))).cuerpo;
    const unico = async (termino, nombre) =>
      (await buscar(termino)).productos.find((producto) => producto.nombre === nombre);

    test('[D1] cada producto trae exactamente los campos del contrato; id es texto y precioMin es número', async () => {
      const cuerpo = await buscar('dprecio');

      expect(Object.keys(cuerpo).sort()).toEqual([...CAMPOS_BUSQUEDA].sort());
      const producto = cuerpo.productos.find(({ nombre }) => nombre === 'Dprecio Leche');
      expect(Object.keys(producto).sort()).toEqual([...CAMPOS_PRODUCTO].sort());
      expect(producto.id).toBe(ids['Dprecio Leche']);
      expect(typeof producto.id).toBe('string');
      expect(typeof producto.precioMin).toBe('number');
    });

    test('[D2] precio para comparar: 6.00 sin oferta y 7.00 con oferta 5.50 → precioMin 5.5', async () => {
      expect((await unico('dprecio', 'Dprecio Leche')).precioMin).toBe(5.5);
    });

    test('[D3] publicaciones de Wong, Plaza Vea y Metro → cantidadComercios 3 y precioMin 4', async () => {
      const producto = await unico('dcomercios', 'Dcomercios Arroz');

      expect(producto).toMatchObject({ cantidadComercios: 3, precioMin: 4 });
    });

    test('[D4] dos publicaciones del mismo comercio (6.00 y 5.00): una vez y precioMin 5', async () => {
      const producto = await unico('dmismo', 'Dmismo Aceite');

      expect(producto).toMatchObject({ cantidadComercios: 1, precioMin: 5 });
    });

    test('[D5] comercio inactivo: no cuenta ni aporta precio; si no queda ninguno el grupo no aparece', async () => {
      const mezcla = await unico('dinactivo', 'Dinactivo Mezcla');

      expect(mezcla).toMatchObject({ cantidadComercios: 1, precioMin: 8 });
      expect(await unico('dinactivo', 'Dinactivo Solo')).toBeUndefined();
    });

    test('[D6] precio con más de 24 h: se usa igual', async () => {
      expect((await unico('dantiguo', 'Dantiguo Sal')).precioMin).toBe(2.5);
    });

    test.each([
      ['A', '1.5 L'],
      ['B', '1 kg'],
      ['C', '400 g'],
      ['D', '6 u'],
      ['E', '6 x 330 ml'],
      ['F', null],
      ['G', '250 ml'],
      ['H', '2 L'],
      ['I', '500 g'],
      ['J', '1.25 kg'],
    ])('[D7] tamaño del grupo "Dtamano %s" → %s', async (letra, esperado) => {
      expect((await unico('dtamano', `Dtamano ${letra}`)).tamano).toBe(esperado);
    });

    test('[D8] marca tal como la escribe el comercio ("Costeño") y null si no hay', async () => {
      expect((await unico('dcomercios', 'Dcomercios Arroz')).marca).toBe('Costeño');
      expect((await unico('dmismo', 'Dmismo Aceite')).marca).toBeNull();
    });

    test('[D9] un grupo sin publicaciones activas no aparece', async () => {
      expect(await unico('dsinpublicaciones', 'Dsinpublicaciones Fideo')).toBeUndefined();
    });
  });

  describe('[E] orden y paginación', () => {
    beforeAll(async () => {
      await limpiarHu03();
      const paginados = Array.from({ length: 25 }, (_, indice) => ({
        nombre: `Zpagina ${String(indice + 1).padStart(2, '0')}`,
        marca: indice < 10 ? 'Marca Diez' : 'Marca Resto',
        publicaciones: una(wong(10 + indice)),
      }));
      await sembrar({
        grupos: [
          { nombre: 'Leche Doble', publicaciones: una(wong(9)) },
          { nombre: 'Leche Doble', publicaciones: una(wong(5)) },
          { nombre: 'Leche Doble', publicaciones: una(wong(5)) },
          { nombre: 'Leche', publicaciones: una(wong(20)) },
          { nombre: 'Lechi', publicaciones: una(wong(1)) },
          ...paginados,
        ],
      });
    });

    test('[E1] primero los que contienen el término; después el resto; con empate, menor precioMin y luego menor id', async () => {
      const respuesta = await pedir(q('leche'));

      const lista = respuesta.cuerpo.productos;
      expect(lista.map((producto) => [producto.nombre, producto.precioMin])).toEqual([
        ['Leche', 20],
        ['Leche Doble', 5],
        ['Leche Doble', 5],
        ['Leche Doble', 9],
        ['Lechi', 1],
      ]);
      expect(BigInt(lista[1].id)).toBeLessThan(BigInt(lista[2].id));
    });

    test('[E2] más de 20 coincidencias: máximo 20 productos y porPagina = 20', async () => {
      const respuesta = await pedir(q('zpagina'));

      expect(respuesta.cuerpo.productos).toHaveLength(20);
      expect(respuesta.cuerpo.porPagina).toBe(20);
    });

    test('[E3, E4] page=2 con 25 coincidencias: los 5 restantes, pagina 2 y total 25', async () => {
      const respuesta = await pedir(q('zpagina', '&page=2'));

      expect(respuesta.cuerpo.productos).toHaveLength(5);
      expect(respuesta.cuerpo).toMatchObject({ pagina: 2, total: 25 });
    });

    test('[E5] page=99 → 200 con productos vacío, total 25 y pagina 99', async () => {
      const respuesta = await pedir(q('zpagina', '&page=99'));

      expect(respuesta.status).toBe(200);
      expect(respuesta.cuerpo).toMatchObject({ productos: [], total: 25, pagina: 99 });
    });

    test('[E4] total es el de todas las páginas, después de los filtros', async () => {
      const respuesta = await pedir(q('zpagina', '&marca=Marca%20Diez'));

      expect(respuesta.cuerpo.total).toBe(10);
      expect(respuesta.cuerpo.productos).toHaveLength(10);
    });

    test('[D10] marcas de todas las coincidencias, no solo de la página actual', async () => {
      const respuesta = await pedir(q('zpagina', '&page=2'));

      expect(respuesta.cuerpo.marcas).toEqual(['Marca Diez', 'Marca Resto']);
    });
  });

  describe('[G] CORS, otro método y contrato', () => {
    beforeAll(async () => {
      await limpiarHu03();
      await sembrar({
        grupos: [
          {
            nombre: 'Leche Gloria Entera 400 g',
            marca: 'Gloria',
            tamanoValor: 400,
            tamanoUnidad: 'g',
            categoria: 'Lácteos',
            publicaciones: una(wong(4.9)),
          },
        ],
      });
    });

    test('[G3] Access-Control-Allow-Origin = CORS_ALLOWED_ORIGIN, también en el 400', async () => {
      const bien = await pedir(q('leche'), { origen: ORIGEN_CORS_DE_PRUEBA });
      const mal = await pedir(q('a'), { origen: ORIGEN_CORS_DE_PRUEBA });

      expect(bien.cabeceras.get('access-control-allow-origin')).toBe(ORIGEN_CORS_DE_PRUEBA);
      expect(mal.cabeceras.get('access-control-allow-origin')).toBe(ORIGEN_CORS_DE_PRUEBA);
    });

    test('[G4] POST /v1/productos → 404 { "message": "Not Found" }', async () => {
      const respuesta = await pedir(q('leche'), { metodo: 'POST' });

      expect(respuesta.status).toBe(404);
      expect(respuesta.cuerpo).toEqual({ message: 'Not Found' });
    });

    test('[G5] las respuestas 200 y 400 validan contra openapi.yaml', async () => {
      const ok = await pedir(q('leche'));
      const vacio = await pedir(q('zzzzz'));
      const error = await pedir(q('a'));

      expect(ok.cuerpo.productos).toHaveLength(1);
      expect(erroresContraOpenapi(RUTA_PRODUCTOS, 200, ok.cuerpo)).toEqual([]);
      expect(erroresContraOpenapi(RUTA_PRODUCTOS, 200, vacio.cuerpo)).toEqual([]);
      expect(erroresContraOpenapi(RUTA_PRODUCTOS, 400, error.cuerpo)).toEqual([]);
    });

    test('[G5] el esquema de openapi.yaml rechaza una respuesta con un campo de más (el validador funciona)', () => {
      const cuerpo = { productos: [], marcas: [], total: 0, pagina: 1, porPagina: 20, extra: true };

      expect(erroresContraOpenapi(RUTA_PRODUCTOS, 200, cuerpo)).not.toEqual([]);
    });
  });
});
