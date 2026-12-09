'use strict';

/**
 * Contrato HU-04 v2, secciones A (validación), B (qué devuelve), C (un precio por comercio), D
 * (disponibilidad, CORS y contrato), E (configuración), F1 (índice) y H4 (servidor local) sobre
 * `GET /v1/productos/{id}/precios`, con la API local y datos que el TESTER inserta en
 * `comparador_test`.
 */

const {
  RUTA_PRECIOS_OPENAPI,
  rutaPrecios,
  MENSAJE_NO_ENCONTRADO,
  CAMPOS_RESPUESTA,
  CAMPOS_PRODUCTO,
  CAMPOS_PRECIO,
  VARIABLE_HORAS,
} = require('../../fixtures/hu04/contratoHu04');
const { MENSAJE_NO_DISPONIBLE } = require('../../fixtures/hu03/contratoHu03');
const { NIVEL_ERROR } = require('../../fixtures/hu01/contratoHu01');
const { ORIGEN_CORS_DE_PRUEBA } = require('../../fixtures/contrato');
const { HOST_LOCAL, HOST_SIN_RESPUESTA, puertoCerrado } = require('../../fixtures/red');
const { erroresContraOpenapi } = require('../../helpers/esquemaOpenapi');
const { iniciarApiHu03, pedir, arrancarYEsperarSalida } = require('../../helpers/apiHu03');
const { conBase } = require('../../helpers/baseHu01');
const { exigirBaseHu03, limpiarHu03, sembrar } = require('../../helpers/baseHu03');
const { prepararEscenarioHu02, prod, catalogoDe } = require('../../helpers/escenarioHu02');

jest.setTimeout(240000);

const errorNoEncontrado = { message: MENSAJE_NO_ENCONTRADO };
const publicar = (comercio, regular, oferta = null, extra = {}) => ({
  comercio,
  regular,
  oferta,
  ...extra,
});
const validar = (status, cuerpo) => erroresContraOpenapi(RUTA_PRECIOS_OPENAPI, status, cuerpo);

describe('[HU-04] GET /v1/productos/{id}/precios', () => {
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
  beforeEach(limpiarHu03);

  const comercios = [
    { slug: 'wong', nombre: 'Wong', activo: true },
    { slug: 'plaza-vea', nombre: 'Plaza Vea', activo: true },
    { slug: 'metro', nombre: 'Metro', activo: true },
    { slug: 'inactivo-prueba', nombre: 'Comercio inactivo', activo: false },
  ];
  const sembrarUno = async (grupo) => {
    const ids = await sembrar({
      comercios,
      grupos: [{ nombre: 'Leche Gloria Entera Lata 400 g', ...grupo }],
    });
    return ids['Leche Gloria Entera Lata 400 g'];
  };

  describe('[A] validación y búsqueda del producto', () => {
    test('[A1] un id que no existe → 404 con el mensaje del contrato', async () => {
      const respuesta = await pedir(rutaPrecios('999999'));

      expect(respuesta.status).toBe(404);
      expect(respuesta.cuerpo).toEqual(errorNoEncontrado);
      expect(validar(404, respuesta.cuerpo)).toEqual([]);
    });

    test.each(['abc', '1.5'])(
      '[A2] el id "%s" no es un número → 404 con el mismo cuerpo',
      async (id) => {
        const respuesta = await pedir(rutaPrecios(id));

        expect(respuesta.status).toBe(404);
        expect(respuesta.cuerpo).toEqual(errorNoEncontrado);
      },
    );

    test('[A2] un id numérico que no cabe en bigint es "inexistente" → 404 con el mismo cuerpo', async () => {
      const respuesta = await pedir(rutaPrecios('99999999999999999999'));

      expect(respuesta.status).toBe(404);
      expect(respuesta.cuerpo).toEqual(errorNoEncontrado);
      expect(validar(404, respuesta.cuerpo)).toEqual([]);
    });

    test('[A3] un grupo con publicaciones solo de comercios inactivos, o sin publicaciones → 404', async () => {
      const ids = await sembrar({
        comercios,
        grupos: [
          { nombre: 'Solo inactivo', publicaciones: [publicar('inactivo-prueba', 3)] },
          { nombre: 'Sin publicaciones' },
        ],
      });

      for (const nombre of ['Solo inactivo', 'Sin publicaciones']) {
        const respuesta = await pedir(rutaPrecios(ids[nombre]));
        expect({ nombre, status: respuesta.status }).toEqual({ nombre, status: 404 });
        expect(respuesta.cuerpo).toEqual(errorNoEncontrado);
      }
    });

    test('[A4] sin cabeceras de autorización → 200 para un producto con precios', async () => {
      const id = await sembrarUno({ publicaciones: [publicar('wong', 5.5)] });

      expect((await pedir(rutaPrecios(id))).status).toBe(200);
    });

    test('[A5] POST /v1/productos/<id>/precios → 404 { "message": "Not Found" }', async () => {
      const id = await sembrarUno({ publicaciones: [publicar('wong', 5.5)] });

      const respuesta = await pedir(rutaPrecios(id), { metodo: 'POST' });

      expect(respuesta.status).toBe(404);
      expect(respuesta.cuerpo).toEqual({ message: 'Not Found' });
    });
  });

  describe('[B] qué devuelve', () => {
    test('[B1, B2] un elemento por comercio con el nombre del comercio y exactamente los campos del contrato', async () => {
      const id = await sembrarUno({
        publicaciones: [
          publicar('wong', 5.5),
          publicar('plaza-vea', 5.9, 4.9),
          publicar('metro', 6.2),
        ],
      });

      const respuesta = await pedir(rutaPrecios(id));

      expect(respuesta.status).toBe(200);
      expect(Object.keys(respuesta.cuerpo).sort()).toEqual([...CAMPOS_RESPUESTA].sort());
      expect(respuesta.cuerpo.precios.map(({ comercio }) => comercio).sort()).toEqual([
        'Metro',
        'Plaza Vea',
        'Wong',
      ]);
      for (const precio of respuesta.cuerpo.precios) {
        expect(Object.keys(precio).sort()).toEqual([...CAMPOS_PRECIO].sort());
        expect(typeof precio.precioRegular).toBe('number');
        expect(typeof precio.precioComparacion).toBe('number');
        expect(typeof precio.actualizadoHoy).toBe('boolean');
      }
      expect(validar(200, respuesta.cuerpo)).toEqual([]);
    });

    test('[B3] precio para comparar: la oferta si existe, si no el regular; precioOferta null sin oferta', async () => {
      const id = await sembrarUno({
        publicaciones: [publicar('plaza-vea', 5.9, 4.9), publicar('wong', 5.5)],
      });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      const porComercio = Object.fromEntries(precios.map((precio) => [precio.comercio, precio]));
      expect(porComercio['Plaza Vea']).toMatchObject({
        precioRegular: 5.9,
        precioOferta: 4.9,
        precioComparacion: 4.9,
      });
      expect(porComercio.Wong).toMatchObject({
        precioRegular: 5.5,
        precioOferta: null,
        precioComparacion: 5.5,
      });
    });

    test('[B4] ordenado de menor a mayor por precioComparacion (4.9, 5.5, 6.2)', async () => {
      const id = await sembrarUno({
        publicaciones: [publicar('wong', 5.5), publicar('plaza-vea', 4.9), publicar('metro', 6.2)],
      });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      expect(precios.map(({ precioComparacion }) => precioComparacion)).toEqual([4.9, 5.5, 6.2]);
    });

    test('[B5] con el mismo precio para comparar se ordena por comercio ascendente', async () => {
      const id = await sembrarUno({
        publicaciones: [publicar('wong', 5), publicar('plaza-vea', 5), publicar('metro', 5)],
      });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      expect(precios.map(({ comercio }) => comercio)).toEqual(['Metro', 'Plaza Vea', 'Wong']);
    });

    test('[B6] fechaCaptura en UTC, formato ISO 8601 con milisegundos', async () => {
      const id = await sembrarUno({
        publicaciones: [publicar('wong', 5.5, null, { fecha: '2026-12-08T09:00:00Z' })],
      });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      expect(precios[0].fechaCaptura).toBe('2026-12-08T09:00:00.000Z');
    });

    test('[B7] actualizadoHoy: false con más de 24 horas, true con menos; el precio se muestra igual', async () => {
      const id = await sembrarUno({
        publicaciones: [
          publicar('wong', 5, null, { horasAtras: 23 }),
          publicar('plaza-vea', 6, null, { horasAtras: 25 }),
        ],
      });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      const porComercio = Object.fromEntries(precios.map((precio) => [precio.comercio, precio]));
      expect(porComercio.Wong.actualizadoHoy).toBe(true);
      expect(porComercio['Plaza Vea']).toMatchObject({
        actualizadoHoy: false,
        precioComparacion: 6,
      });
    });

    test('[B8] url tal como se guardó', async () => {
      const url = 'https://www.wong.pe/leche-gloria/p?sku=1';
      const id = await sembrarUno({ publicaciones: [publicar('wong', 5.5, null, { url })] });

      expect((await pedir(rutaPrecios(id))).cuerpo.precios[0].url).toBe(url);
    });

    test.each([
      [
        'con marca y tamaño',
        { marca: 'Gloria', tamanoValor: 400, tamanoUnidad: 'g' },
        { marca: 'Gloria', tamano: '400 g' },
      ],
      ['sin marca ni tamaño', {}, { marca: null, tamano: null }],
      [
        'multipaquete',
        { marca: 'Coca Cola', tamanoValor: 330, tamanoUnidad: 'ml', multiplo: 6 },
        { marca: 'Coca Cola', tamano: '6 x 330 ml' },
      ],
      ['litros', { tamanoValor: 1500, tamanoUnidad: 'ml' }, { marca: null, tamano: '1.5 L' }],
    ])('[B9] datos del producto %s', async (_caso, datos, esperado) => {
      const id = await sembrarUno({ ...datos, publicaciones: [publicar('wong', 5.5)] });

      const { producto } = (await pedir(rutaPrecios(id))).cuerpo;

      expect(Object.keys(producto).sort()).toEqual([...CAMPOS_PRODUCTO].sort());
      expect(producto).toEqual({ id, nombre: 'Leche Gloria Entera Lata 400 g', ...esperado });
      expect(typeof producto.id).toBe('string');
    });

    test('[B10] una publicación de un comercio inactivo no aparece', async () => {
      const id = await sembrarUno({
        publicaciones: [publicar('wong', 5.5), publicar('inactivo-prueba', 1)],
      });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      expect(precios.map(({ comercio }) => comercio)).toEqual(['Wong']);
    });
  });

  describe('[C] un precio por comercio', () => {
    test('[C1] dos publicaciones de Wong (6.00 y 5.00) → un elemento de Wong, con 5.00', async () => {
      const id = await sembrarUno({ publicaciones: [publicar('wong', 6), publicar('wong', 5)] });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      expect(precios).toHaveLength(1);
      expect(precios[0]).toMatchObject({ comercio: 'Wong', precioComparacion: 5 });
    });

    test('[C2] oferta contra regular: gana la de precioComparacion 5.5 (la oferta de la primera)', async () => {
      const id = await sembrarUno({
        publicaciones: [publicar('wong', 7, 5.5), publicar('wong', 6)],
      });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      expect(precios).toHaveLength(1);
      expect(precios[0]).toMatchObject({
        precioRegular: 7,
        precioOferta: 5.5,
        precioComparacion: 5.5,
      });
    });

    test('[C3] empate entre publicaciones del mismo comercio: la de fecha_captura más reciente', async () => {
      const id = await sembrarUno({
        publicaciones: [
          publicar('wong', 5, null, { horasAtras: 10, url: 'https://www.wong.pe/vieja/p' }),
          publicar('wong', 5, null, { horasAtras: 2, url: 'https://www.wong.pe/reciente/p' }),
        ],
      });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      expect(precios).toHaveLength(1);
      expect(precios[0].url).toBe('https://www.wong.pe/reciente/p');
    });

    test('[C3] con la misma fecha, la de menor id', async () => {
      const fecha = '2026-12-08T09:00:00Z';
      const id = await sembrarUno({
        publicaciones: [
          publicar('wong', 5, null, { fecha, url: 'https://www.wong.pe/primera/p' }),
          publicar('wong', 5, null, { fecha, url: 'https://www.wong.pe/segunda/p' }),
        ],
      });

      const { precios } = (await pedir(rutaPrecios(id))).cuerpo;

      expect(precios[0].url).toBe('https://www.wong.pe/primera/p');
    });

    test('[C4] las dos filas de publicacion siguen guardadas y sin cambios', async () => {
      const id = await sembrarUno({ publicaciones: [publicar('wong', 6), publicar('wong', 5)] });
      const leer = () =>
        conBase(async (cliente) => {
          const { rows } = await cliente.query(
            `SELECT id, precio_regular::text AS regular, precio_oferta::text AS oferta, fecha_captura
               FROM publicacion WHERE grupo_id = $1 ORDER BY id`,
            [id],
          );
          return rows;
        });
      const antes = await leer();

      await pedir(rutaPrecios(id));

      expect(antes).toHaveLength(2);
      expect(await leer()).toEqual(antes);
    });
  });

  describe('[D] CORS, contrato y scrapers', () => {
    test('[D3] Access-Control-Allow-Origin = CORS_ALLOWED_ORIGIN en el 200 y en el 404', async () => {
      const id = await sembrarUno({ publicaciones: [publicar('wong', 5.5)] });

      const bien = await pedir(rutaPrecios(id), { origen: ORIGEN_CORS_DE_PRUEBA });
      const mal = await pedir(rutaPrecios('999999'), { origen: ORIGEN_CORS_DE_PRUEBA });

      expect(bien.cabeceras.get('access-control-allow-origin')).toBe(ORIGEN_CORS_DE_PRUEBA);
      expect(mal.cabeceras.get('access-control-allow-origin')).toBe(ORIGEN_CORS_DE_PRUEBA);
    });

    test('[D4] las respuestas 200 y 404 validan contra openapi.yaml; el validador rechaza un campo de más', async () => {
      const id = await sembrarUno({
        publicaciones: [publicar('wong', 5.5), publicar('plaza-vea', 5.9, 4.9)],
      });

      const ok = await pedir(rutaPrecios(id));
      const noEncontrado = await pedir(rutaPrecios('999999'));

      expect(validar(200, ok.cuerpo)).toEqual([]);
      expect(validar(404, noEncontrado.cuerpo)).toEqual([]);
      expect(validar(200, { ...ok.cuerpo, extra: true })).not.toEqual([]);
    });

    test('[D5] con la actualización diaria fallando por completo, la API devuelve los mismos precios y su fecha original', async () => {
      const id = await sembrarUno({
        publicaciones: [publicar('wong', 5.5, null, { horasAtras: 30 })],
      });
      const caen = () => ({ status: 500 });
      const escenario = await prepararEscenarioHu02({
        comercios: [
          { clave: 'wong', catalogo: catalogoDe(prod('Leche Gloria', 'Gloria')), alBuscar: caen },
        ],
      });
      try {
        const antes = await pedir(rutaPrecios(id));

        const ejecucion = await escenario.ejecutar();
        const despues = await pedir(rutaPrecios(id));

        expect(ejecucion.codigo).toBe(0);
        expect(despues.status).toBe(200);
        expect(despues.cuerpo).toEqual(antes.cuerpo);
        expect(despues.cuerpo.precios[0].actualizadoHoy).toBe(false);
      } finally {
        await escenario.cerrar();
      }
    });
  });

  test('[H4] el servidor local sirve las cuatro rutas del catálogo, incluida la que lleva parámetro', async () => {
    const id = await sembrarUno({ publicaciones: [publicar('wong', 5.5)], categoria: 'Lácteos' });

    const rutas = ['/v1/health', '/v1/productos?q=leche', '/v1/categorias', rutaPrecios(id)];
    const estados = [];
    for (const ruta of rutas) estados.push((await pedir(ruta)).status);

    expect(estados).toEqual([200, 200, 200, 200]);
  });

  test('[F1] hay un índice válido sobre publicacion (grupo_id)', async () => {
    const indices = await conBase(async (cliente) => {
      const { rows } = await cliente.query(
        `SELECT pg_get_indexdef(i.indexrelid) AS definicion, i.indisvalid AS valido
           FROM pg_index i WHERE i.indrelid = 'publicacion'::regclass AND NOT i.indisprimary`,
      );
      return rows;
    });

    const sobreGrupo = indices.filter(({ definicion }) =>
      /\((grupo_id)(,|\))/.test(definicion.replace(/^.*?USING \w+ /, '')),
    );
    expect(sobreGrupo.length).toBeGreaterThan(0);
    expect(sobreGrupo.some(({ valido }) => valido)).toBe(true);
  });
});

describe('[HU-04 D1] base caída', () => {
  beforeAll(exigirBaseHu03);

  test.each([
    [
      'la base rechaza la conexión',
      async () => ({ DB_HOST: HOST_LOCAL, DB_PORT: String(await puertoCerrado()) }),
    ],
    ['la base no responde', async () => ({ DB_HOST: HOST_SIN_RESPUESTA, DB_PORT: '5432' })],
  ])(
    '%s → 503 { "message": "Servicio no disponible." } sin quedar colgada',
    async (_caso, destino) => {
      const api = await iniciarApiHu03({
        entorno: { ...(await destino()), DB_CONNECT_TIMEOUT_MS: '2000' },
      });
      try {
        const respuesta = await pedir(rutaPrecios('130'));

        expect(respuesta.status).toBe(503);
        expect(respuesta.cuerpo).toEqual({ message: MENSAJE_NO_DISPONIBLE });
        expect(respuesta.duracionMs).toBeLessThan(3000);
        expect(validar(503, respuesta.cuerpo)).toEqual([]);
      } finally {
        await api.detener();
      }
    },
  );
});

describe('[HU-04 E] HORAS_PRECIO_VIGENTE', () => {
  beforeAll(exigirBaseHu03);
  afterEach(limpiarHu03);

  test('[E1] con otro valor cambia el resultado de B7 sin tocar código', async () => {
    await limpiarHu03();
    const ids = await sembrar({
      comercios: [{ slug: 'wong', nombre: 'Wong', activo: true }],
      grupos: [
        { nombre: 'Antiguo', publicaciones: [publicar('wong', 5, null, { horasAtras: 25 })] },
        { nombre: 'Reciente', publicaciones: [publicar('wong', 5, null, { horasAtras: 0.5 })] },
      ],
    });
    const lectura = {};
    for (const horas of ['1', '24', '48']) {
      const api = await iniciarApiHu03({ horas });
      try {
        lectura[horas] = {
          antiguo: (await pedir(rutaPrecios(ids.Antiguo))).cuerpo.precios[0].actualizadoHoy,
          reciente: (await pedir(rutaPrecios(ids.Reciente))).cuerpo.precios[0].actualizadoHoy,
        };
      } finally {
        await api.detener();
      }
    }

    expect(lectura['1']).toEqual({ antiguo: false, reciente: true });
    expect(lectura['24']).toEqual({ antiguo: false, reciente: true });
    expect(lectura['48']).toEqual({ antiguo: true, reciente: true });
  });

  describe('[E2] falta, está vacía o no es válida: la API no arranca y el log error nombra la variable', () => {
    test.each([
      ['sin definir', { quitar: [VARIABLE_HORAS] }],
      ['vacía (cuenta como que falta)', { entorno: { [VARIABLE_HORAS]: '' } }],
      ['no es un número', { entorno: { [VARIABLE_HORAS]: 'mucho' } }],
      ['no es entera', { entorno: { [VARIABLE_HORAS]: '2.5' } }],
      ['es 0', { entorno: { [VARIABLE_HORAS]: '0' } }],
      ['es negativa', { entorno: { [VARIABLE_HORAS]: '-4' } }],
    ])('%s', async (_caso, opciones) => {
      const resultado = await arrancarYEsperarSalida({ ...opciones, esperaMs: 25000 });

      expect(resultado.termino).toBe(true);
      expect(resultado.codigo).not.toBe(0);
      const errores = resultado.logs.filter(
        (log) => log.level === NIVEL_ERROR && JSON.stringify(log).includes(VARIABLE_HORAS),
      );
      expect({ nombra: errores.length > 0, salida: resultado.lineas.join('\n') }).toMatchObject({
        nombra: true,
      });
    });
  });
});
