'use strict';

/**
 * Contrato HU-02, comportamiento R: persistencia, resiliencia y repetición (R1–R7).
 *
 * R1 solo se prueba por la vía que ofrece la interfaz observable: la web falla a mitad de un
 * comercio. Que falle la propia escritura en la base queda NO VERIFICADO (ver el informe).
 */

const { COMERCIOS, MENSAJE_FINAL } = require('../../fixtures/hu01/contratoHu01');
const { MENSAJE_AGRUPACION, CAMPOS_LOG_AGRUPACION } = require('../../fixtures/hu02/contratoHu02');
const {
  SLUG_A,
  SLUG_B,
  prod,
  catalogoDe,
  exigirBaseHu02,
  contextoDeSuite,
  ejecutarBien,
} = require('../../helpers/escenarioHu02');
const {
  partirDeBaseLimpiaHu02,
  publicacionesConGrupo,
  contarGrupos,
  idsDeGrupos,
  dejarComoHu01,
} = require('../../helpers/baseHu02');
const { huella } = require('../../helpers/pruebaHu01');

jest.setTimeout(180000);

const METRO = COMERCIOS.metro.slug;
const COCA = 'Coca Cola';

const fallaSiempre = () => ({ status: 500 });

/** Lo que una publicación debe conservar para decir "no cambió": la huella de HU-01 y su grupo. */
function conservado(fila) {
  return { ...huella(fila), grupo_id: String(fila.grupo_id) };
}

describe('[HU-02 R] persistencia, resiliencia y repetición', () => {
  const ctx = contextoDeSuite();

  beforeAll(exigirBaseHu02);
  beforeEach(partirDeBaseLimpiaHu02);
  afterEach(ctx.cerrarTodo);

  describe('[R1] todo o nada por comercio', () => {
    const catalogoCompleto = () => ({
      producto: [
        prod('Coca Cola 1.5L', COCA, { link: '/r1-coca/p' }),
        prod('Arroz Costeño 1 kg', 'Costeño', { link: '/r1-arroz/p' }),
      ],
      arroz: [prod('Arroz Paisana 1 kg', 'Paisana', { link: '/r1-paisana/p' })],
    });

    test('un comercio con filas agrupadas falla después de leer parte de sus productos → ninguna fila cambia (precios, fecha_captura, grupo_id) y no se crea ningún grupo', async () => {
      let fallarArroz = false;
      const escenario = await ctx.preparar({
        comercios: [
          {
            clave: 'metro',
            catalogo: catalogoCompleto(),
            alBuscar: ({ termino }) =>
              fallarArroz && termino === 'arroz' ? { status: 500 } : null,
          },
        ],
        busquedas: ['producto', 'arroz'],
      });
      await ejecutarBien(escenario);
      const antes = (await publicacionesConGrupo(METRO)).map(conservado);
      const gruposAntes = await idsDeGrupos();
      expect(antes).toHaveLength(3);
      for (const fila of antes) expect(fila.grupo_id).not.toBe('null');

      fallarArroz = true;
      escenario.webs[METRO].cambiarCatalogo({
        producto: [
          prod('Coca Cola 1.5L', COCA, { link: '/r1-coca/p', listPrice: 20, price: 18 }),
          prod('Leche Gloria Entera 1 L', 'Gloria', { link: '/r1-leche-nueva/p' }),
        ],
        arroz: catalogoCompleto().arroz,
      });
      await ejecutarBien(escenario);

      expect((await publicacionesConGrupo(METRO)).map(conservado)).toEqual(antes);
      expect(await idsDeGrupos()).toEqual(gruposAntes);
      expect(escenario.dlq().filter((entrada) => entrada.comercio === METRO)).toHaveLength(1);
    });

    test('un comercio que falla en su primera ejecución, después de leer parte de sus productos, no deja filas ni grupos', async () => {
      const escenario = await ctx.preparar({
        comercios: [
          {
            clave: 'metro',
            catalogo: catalogoCompleto(),
            alBuscar: ({ termino }) => (termino === 'arroz' ? { status: 500 } : null),
          },
        ],
        busquedas: ['producto', 'arroz'],
      });

      await ejecutarBien(escenario);

      expect(await publicacionesConGrupo(METRO)).toEqual([]);
      expect(await contarGrupos()).toBe(0);
      expect(escenario.dlq().filter((entrada) => entrada.comercio === METRO)).toHaveLength(1);
    });
  });

  test('[R2] 1 de 3 comercios falla → los otros 2 quedan guardados y agrupados', async () => {
    const escenario = await ctx.preparar({
      comercios: [
        { clave: 'wong', catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA)) },
        { clave: 'plazaVea', catalogo: catalogoDe(prod('Gaseosa Coca-Cola 1,5 L', 'Coca-Cola')) },
        {
          clave: 'metro',
          catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA)),
          alBuscar: fallaSiempre,
        },
      ],
    });

    await ejecutarBien(escenario);

    const deWong = await publicacionesConGrupo(SLUG_A);
    const dePlazaVea = await publicacionesConGrupo(SLUG_B);
    expect(deWong).toHaveLength(1);
    expect(dePlazaVea).toHaveLength(1);
    expect(deWong[0].grupo_id).not.toBeNull();
    expect(dePlazaVea[0].grupo_id).not.toBeNull();
    expect(await publicacionesConGrupo(METRO)).toEqual([]);
  });

  test('[R3] dos ejecuciones seguidas con las mismas webs → la segunda no crea ningún producto_grupo y ninguna publicación cambia de grupo_id', async () => {
    const escenario = await ctx.preparar({
      comercios: [
        {
          clave: 'wong',
          catalogo: catalogoDe(
            prod('Coca Cola 1.5L', COCA, { link: '/r3-a/p' }),
            prod('Arroz Costeño 1 kg', 'Costeño', { link: '/r3-b/p' }),
          ),
        },
        { clave: 'plazaVea', catalogo: catalogoDe(prod('Gaseosa Coca-Cola 1,5 L', 'Coca-Cola')) },
      ],
    });
    await ejecutarBien(escenario);
    const gruposAntes = await idsDeGrupos();
    const asignacionAntes = [
      ...(await publicacionesConGrupo(SLUG_A)),
      ...(await publicacionesConGrupo(SLUG_B)),
    ].map(({ url, grupo_id: grupo }) => [url, String(grupo)]);

    await ejecutarBien(escenario);

    expect(await idsDeGrupos()).toEqual(gruposAntes);
    expect(
      [...(await publicacionesConGrupo(SLUG_A)), ...(await publicacionesConGrupo(SLUG_B))].map(
        ({ url, grupo_id: grupo }) => [url, String(grupo)],
      ),
    ).toEqual(asignacionAntes);
  });

  describe('[R4] publicación ya agrupada', () => {
    async function ejecutarYCambiar(cambio) {
      const escenario = await ctx.preparar({
        comercios: [
          {
            clave: 'wong',
            catalogo: catalogoDe(
              prod('Coca Cola 1.5L', COCA, { link: '/r4/p', listPrice: 6, price: 6 }),
            ),
          },
        ],
      });
      await ejecutarBien(escenario);
      const [antes] = await publicacionesConGrupo(SLUG_A);
      expect(antes.grupo_id).not.toBeNull();

      escenario.webs[SLUG_A].cambiarCatalogo(catalogoDe(cambio));
      await ejecutarBien(escenario);
      const filas = await publicacionesConGrupo(SLUG_A);
      expect(filas).toHaveLength(1);
      return { antes, despues: filas[0] };
    }

    test('la web cambia el precio → se actualizan precios y fecha_captura y conserva su grupo_id', async () => {
      const { antes, despues } = await ejecutarYCambiar(
        prod('Coca Cola 1.5L', COCA, { link: '/r4/p', listPrice: 8, price: 7 }),
      );

      expect(despues).toMatchObject({ precio_regular: '8.00', precio_oferta: '7.00' });
      expect(new Date(despues.fecha_captura).getTime()).toBeGreaterThan(
        new Date(antes.fecha_captura).getTime(),
      );
      expect(String(despues.grupo_id)).toBe(String(antes.grupo_id));
    });

    test('la web cambia el nombre (misma url) → conserva su grupo_id: no se reagrupa (decisión 7)', async () => {
      const { antes, despues } = await ejecutarYCambiar(
        prod('Coca Cola Zero 1.5L', COCA, { link: '/r4/p', listPrice: 6, price: 6 }),
      );

      expect(String(despues.grupo_id)).toBe(String(antes.grupo_id));
    });
  });

  test('[R5] publicaciones de HU-01 con grupo_id nulo → quedan agrupadas en la primera ejecución posterior', async () => {
    const escenario = await ctx.preparar({
      comercios: [
        {
          clave: 'wong',
          catalogo: catalogoDe(
            prod('Coca Cola 1.5L', COCA, { link: '/r5-a/p' }),
            prod('Arroz Costeño 1 kg', 'Costeño', { link: '/r5-b/p' }),
          ),
        },
      ],
    });
    await ejecutarBien(escenario);
    await dejarComoHu01(SLUG_A);
    const sinGrupo = await publicacionesConGrupo(SLUG_A);
    expect(sinGrupo).toHaveLength(2);
    for (const fila of sinGrupo) expect(fila.grupo_id).toBeNull();
    expect(await contarGrupos()).toBe(0);

    const ejecucion = await ejecutarBien(escenario);

    // Decisión 26: las dos pasaron de grupo nulo a no nulo en esta ejecución.
    expect(
      ejecucion.logs.filter((log) => log.message === MENSAJE_AGRUPACION && log.comercio === SLUG_A),
    ).toEqual([expect.objectContaining({ gruposCreados: 2, publicacionesAgrupadas: 2 })]);

    const filas = await publicacionesConGrupo(SLUG_A);
    expect(filas).toHaveLength(2);
    for (const fila of filas) {
      expect(fila.grupo_id).not.toBeNull();
      expect(fila.nombre_normalizado).not.toBeNull();
    }
    expect(await contarGrupos()).toBe(2);
  });

  test('[R6] una publicación agrupada que hoy no publica la web → su fila y su grupo_id se conservan y el grupo no se borra', async () => {
    const escenario = await ctx.preparar({
      comercios: [
        {
          clave: 'wong',
          catalogo: catalogoDe(
            prod('Coca Cola 1.5L', COCA, { link: '/r6-a/p' }),
            prod('Arroz Costeño 1 kg', 'Costeño', { link: '/r6-b/p' }),
          ),
        },
      ],
    });
    await ejecutarBien(escenario);
    const antes = (await publicacionesConGrupo(SLUG_A)).map(conservado);
    const gruposAntes = await idsDeGrupos();
    expect(antes).toHaveLength(2);

    escenario.webs[SLUG_A].cambiarCatalogo(
      catalogoDe(prod('Arroz Costeño 1 kg', 'Costeño', { link: '/r6-b/p' })),
    );
    await ejecutarBien(escenario);

    const despues = (await publicacionesConGrupo(SLUG_A)).map(conservado);
    const quePersiste = antes.find(({ url }) => url.includes('r6-a'));
    expect(despues.find(({ url }) => url.includes('r6-a'))).toEqual(quePersiste);
    expect(await idsDeGrupos()).toEqual(gruposAntes);
  });

  describe('[R7] resumen de agrupación', () => {
    test('un log info "Agrupación terminada" por comercio guardado, con comercio, gruposCreados y publicacionesAgrupadas; el log final de HU-01 no cambia', async () => {
      const escenario = await ctx.preparar({
        comercios: [
          {
            clave: 'wong',
            catalogo: catalogoDe(
              prod('Coca Cola 1.5L', COCA),
              prod('Arroz Costeño 1 kg', 'Costeño'),
            ),
          },
          {
            clave: 'plazaVea',
            catalogo: catalogoDe(
              prod('Gaseosa Coca-Cola 1,5 L', 'Coca-Cola'),
              prod('Arroz Paisana 1 kg', 'Paisana'),
            ),
          },
          {
            clave: 'metro',
            catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA)),
            alBuscar: fallaSiempre,
          },
        ],
      });

      const ejecucion = await ejecutarBien(escenario);

      const resumenes = ejecucion.logs.filter((log) => log.message === MENSAJE_AGRUPACION);
      expect(resumenes.map(({ comercio }) => comercio).sort()).toEqual([SLUG_A, SLUG_B].sort());
      for (const resumen of resumenes) {
        expect(resumen.level).toBe('info');
        for (const campo of CAMPOS_LOG_AGRUPACION) expect(resumen).toHaveProperty(campo);
        expect(Number.isInteger(resumen.gruposCreados)).toBe(true);
        expect(Number.isInteger(resumen.publicacionesAgrupadas)).toBe(true);
        // Decisión 26: las que pasaron de grupo nulo a no nulo, hayan creado el grupo o se hayan unido.
        expect(resumen.publicacionesAgrupadas).toBe(2);
      }
      // Hay 3 grupos distintos en total: Coca Cola 1.5L (2 publicaciones), Arroz Costeño y Paisana.
      // El orden de los comercios no está fijado (decisión 27): solo se exige la suma.
      expect(resumenes.reduce((suma, { gruposCreados }) => suma + gruposCreados, 0)).toBe(3);
      expect(await contarGrupos()).toBe(3);

      const finales = ejecucion.logs.filter((log) => log.message === MENSAJE_FINAL);
      expect(finales).toEqual([expect.objectContaining({ comerciosOk: 2, comerciosFallidos: 1 })]);
    });

    test('segunda ejecución con las mismas webs: gruposCreados y publicacionesAgrupadas son 0 (las que ya tenían grupo no cuentan, decisión 26)', async () => {
      const escenario = await ctx.preparar({
        comercios: [
          {
            clave: 'wong',
            catalogo: catalogoDe(prod('Coca Cola 1.5L', COCA, { link: '/r7-a/p' })),
          },
          {
            clave: 'plazaVea',
            catalogo: catalogoDe(prod('Gaseosa Coca-Cola 1,5 L', 'Coca-Cola', { link: '/r7-b/p' })),
          },
        ],
      });
      await ejecutarBien(escenario);

      const ejecucion = await ejecutarBien(escenario);

      const resumenes = ejecucion.logs.filter((log) => log.message === MENSAJE_AGRUPACION);
      expect(resumenes.map(({ comercio }) => comercio).sort()).toEqual([SLUG_A, SLUG_B].sort());
      for (const resumen of resumenes) {
        expect(resumen).toMatchObject({ gruposCreados: 0, publicacionesAgrupadas: 0 });
      }
    });
  });
});
