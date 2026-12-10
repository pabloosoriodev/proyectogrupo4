'use strict';

/**
 * Contrato HU-02 v5, sección RG: `npm run db:reagrupar` (decisión 32), en `comparador_test`.
 * RG10 (nunca automático) va en `tests/unit/hu02/reagruparFueraDelDespliegue.test.js`.
 *
 * Base de partida "de la v4" (RG1, RG2): `npm run scrape:local` guarda 8 publicaciones de dos
 * comercios (casos S1, S2, S5 y S6) y después el TESTER junta en un mismo grupo las dos tortas (S1)
 * y las dos latas de atún (S2), como las dejaba la regla v4. Con la regla v5, desde cero, quedan
 * 6 grupos: Primor (S6) y Laive (S5) juntos, y las tortas y las latas cada una en el suyo.
 *
 * El comando corre siempre a través de un proxy que solo deja pasar conexiones a
 * `comparador_test` (`helpers/proxyPostgres.js`). `db:reagrupar` actúa sobre toda la base de
 * pruebas, por eso RG1, RG3, RG4, RG8 y RG9 miran todas las filas, no solo las de esta suite.
 */

const { COMERCIOS, NIVEL_ERROR, NIVEL_INFO } = require('../../fixtures/hu01/contratoHu01');
const {
  VARIABLE_UMBRAL,
  CLAVE_MARCAS,
  CLAVE_GENERICOS,
  CLAVE_VARIANTES,
  CLAVE_PALABRAS_VACIAS,
  MENSAJE_REAGRUPACION,
  CAMPOS_LOG_REAGRUPACION,
} = require('../../fixtures/hu02/contratoHu02');
const fs = require('fs');
const { describirEjecucion } = require('../../helpers/scrapeLocal');
const {
  prod,
  catalogoDe,
  exigirBaseHu02,
  contextoDeSuite,
  ejecutarBien,
} = require('../../helpers/escenarioHu02');
const { partirDeBaseLimpiaHu02 } = require('../../helpers/baseHu02');
const {
  ejecutarReagrupar,
  fotoDePublicaciones,
  fotoDeGrupos,
  idsDeGrupos,
  gruposSinPublicaciones,
  publicacionesSinGrupo,
  publicacionesDe,
  reparto,
  sembrarGruposV4,
  bloqueosDeLaSesion,
  leerEnParalelo,
} = require('../../helpers/reagruparHu02');

jest.setTimeout(300000);

const WONG = COMERCIOS.wong.slug;
const PLAZA_VEA = COMERCIOS.plazaVea.slug;

const PRODUCTOS = Object.freeze({
  torta6: { slug: WONG, nombre: 'Torta Tres Leches 6 Porciones', marca: 'Cuisine & Co' },
  torta10: { slug: PLAZA_VEA, nombre: 'Torta Tres Leches 10 Porciones', marca: 'Cuisine & Co' },
  corvina: {
    slug: WONG,
    nombre: 'Origens Comida para Gatos Filete de Atún con Corvina Lata 85 g',
    marca: 'Origens',
  },
  sola: {
    slug: PLAZA_VEA,
    nombre: 'Origens Comida para Gatos Filete de Atún Lata 85 g',
    marca: 'Origens',
  },
  primorA: { slug: WONG, nombre: 'Filete de Atún Primor 140g', marca: 'Primor' },
  primorB: { slug: PLAZA_VEA, nombre: 'Filete Atún Primor 140g', marca: 'Primor' },
  laiveA: {
    slug: WONG,
    nombre: 'Leche Light sin Lactosa UHT LAIVE Bolsa 800ml',
    marca: 'Laive',
  },
  laiveB: {
    slug: PLAZA_VEA,
    nombre: 'Leche UHT Light Laive Sin Lactosa Bolsa 800ml',
    marca: 'Laive',
  },
});

const miembro = (clave) => `${PRODUCTOS[clave].slug}|${PRODUCTOS[clave].nombre}`;
const grupoDe = (...claves) => claves.map(miembro).sort();

/** Reparto v5 desde cero, según los casos S1, S2, S5 y S6 del contrato. */
const REPARTO_V5 = reparto(
  [
    ['primorA', 'primorB'],
    ['laiveA', 'laiveB'],
    ['torta6'],
    ['torta10'],
    ['corvina'],
    ['sola'],
  ].flatMap((claves, indice) =>
    claves.map((clave) => ({ ...PRODUCTOS[clave], grupo: String(indice) })),
  ),
);

/** Escrituras y bloqueos que el comando no puede usar (RG6). */
const SENTENCIA_PROHIBIDA = /\block\s+table\b|\btruncate\b|^\s*(alter|create|drop)\b/i;
const MODOS_PERMITIDOS = new Set(['AccessShareLock', 'RowShareLock', 'RowExclusiveLock']);

describe('[HU-02 RG] npm run db:reagrupar', () => {
  const ctx = contextoDeSuite();

  beforeAll(exigirBaseHu02);

  /**
   * Guarda las 8 publicaciones con `scrape:local`, anota el reparto desde cero y siembra los dos
   * grupos de la v4. Devuelve el escenario (para su `rutaConfig`) y el reparto desde cero.
   */
  async function prepararBaseV4() {
    await partirDeBaseLimpiaHu02();
    const catalogo = (slug) =>
      catalogoDe(
        ...Object.values(PRODUCTOS)
          .filter((producto) => producto.slug === slug)
          .map(({ nombre, marca }) => prod(nombre, marca)),
      );
    const escenario = await ctx.preparar({
      comercios: [
        { clave: 'wong', catalogo: catalogo(WONG) },
        { clave: 'plazaVea', catalogo: catalogo(PLAZA_VEA) },
      ],
    });
    await ejecutarBien(escenario);

    const publicaciones = await publicacionesDe([WONG, PLAZA_VEA]);
    expect(publicaciones).toHaveLength(Object.keys(PRODUCTOS).length);
    const desdeCero = reparto(publicaciones);
    const idDe = (clave) =>
      publicaciones.find(
        ({ slug, nombre }) => slug === PRODUCTOS[clave].slug && nombre === PRODUCTOS[clave].nombre,
      ).id;

    await sembrarGruposV4([
      [idDe('torta6'), idDe('torta10')],
      [idDe('corvina'), idDe('sola')],
    ]);
    const sembrado = reparto(await publicacionesDe([WONG, PLAZA_VEA]));
    expect(sembrado).toContainEqual(grupoDe('torta6', 'torta10'));
    expect(sembrado).toContainEqual(grupoDe('corvina', 'sola'));
    return { escenario, desdeCero };
  }

  describe('una ejecución sobre una base agrupada con la regla v4', () => {
    let desdeCero;
    let ejecucion;
    let antes;
    let despues;
    let gruposAntes;
    let gruposDespues;

    beforeAll(async () => {
      const preparado = await prepararBaseV4();
      desdeCero = preparado.desdeCero;
      antes = await fotoDePublicaciones();
      gruposAntes = await idsDeGrupos();
      ({ ejecucion } = await ejecutarReagrupar({ rutaConfig: preparado.escenario.rutaConfig }));
      despues = await fotoDePublicaciones();
      gruposDespues = await idsDeGrupos();
    });

    afterAll(ctx.cerrarTodo);

    test('[RG1] código 0, todas las publicaciones con grupo_id no nulo, y las tortas (S1) y las latas (S2) quedan en 4 grupos distintos', async () => {
      expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).toMatchObject({
        codigo: 0,
      });
      expect(await publicacionesSinGrupo()).toBe(0);
      const publicaciones = await publicacionesDe([WONG, PLAZA_VEA]);
      const grupoDeProducto = (clave) =>
        publicaciones.find(
          ({ slug, nombre }) =>
            slug === PRODUCTOS[clave].slug && nombre === PRODUCTOS[clave].nombre,
        ).grupo;
      const grupos = ['torta6', 'torta10', 'corvina', 'sola'].map(grupoDeProducto);
      expect(new Set(grupos).size).toBe(4);
    });

    test('[RG1, RG2] el reparto queda igual que agrupando desde cero con la regla v5 (S1, S2, S5 y S6), sin importar los id de los grupos', async () => {
      const ahora = reparto(await publicacionesDe([WONG, PLAZA_VEA]));

      expect(ahora).toEqual(REPARTO_V5);
      // "Desde cero" observado: lo que dejó `scrape:local` sobre la base limpia, antes de sembrar.
      expect(ahora).toEqual(desdeCero);
    });

    test('[RG3] ningún producto_grupo queda sin publicaciones', async () => {
      expect(await gruposSinPublicaciones()).toEqual([]);
    });

    test('[RG4] ninguna otra columna de publicacion cambia (precios, fecha_captura, url, nombres, comercio_id)', () => {
      expect([...despues.keys()]).toEqual([...antes.keys()]);
      const cambiadas = [...antes]
        .filter(
          ([id, { columnas }]) =>
            JSON.stringify(despues.get(id).columnas) !== JSON.stringify(columnas),
        )
        .map(([id]) => ({ id, antes: antes.get(id).columnas, despues: despues.get(id).columnas }));
      expect(cambiadas).toEqual([]);
    });

    test('[RG9] un log info "Reagrupación terminada" con publicacionesReagrupadas, gruposCreados y gruposEliminados que coinciden con la base', () => {
      const finales = ejecucion.logs.filter(
        (log) => log.level === NIVEL_INFO && log.message === MENSAJE_REAGRUPACION,
      );
      expect({ finales, detalle: describirEjecucion(ejecucion) }).toMatchObject({
        finales: [expect.any(Object)],
      });
      const [final] = finales;
      for (const campo of CAMPOS_LOG_REAGRUPACION) {
        expect({ campo, valor: final[campo] }).toEqual({ campo, valor: expect.any(Number) });
      }

      const reagrupadas = [...antes].filter(
        ([id, { grupo }]) => despues.get(id).grupo !== grupo,
      ).length;
      const creados = gruposDespues.filter((id) => !gruposAntes.includes(id)).length;
      const eliminados = gruposAntes.filter((id) => !gruposDespues.includes(id)).length;
      expect({
        publicacionesReagrupadas: final.publicacionesReagrupadas,
        gruposCreados: final.gruposCreados,
        gruposEliminados: final.gruposEliminados,
      }).toEqual({
        publicacionesReagrupadas: reagrupadas,
        gruposCreados: creados,
        gruposEliminados: eliminados,
      });
    });
  });

  describe('[RG5] repetible', () => {
    afterAll(ctx.cerrarTodo);

    test('dos ejecuciones seguidas: la segunda no cambia el reparto ni crea grupos nuevos', async () => {
      const { escenario } = await prepararBaseV4();
      const primera = await ejecutarReagrupar({ rutaConfig: escenario.rutaConfig });
      expect({ codigo: primera.ejecucion.codigo }).toEqual({ codigo: 0 });
      const repartoPrimera = await fotoDePublicaciones();
      const gruposPrimera = await idsDeGrupos();

      const segunda = await ejecutarReagrupar({ rutaConfig: escenario.rutaConfig });

      expect({
        codigo: segunda.ejecucion.codigo,
        detalle: describirEjecucion(segunda.ejecucion),
      }).toMatchObject({ codigo: 0 });
      const repartoSegunda = await fotoDePublicaciones();
      expect([...repartoPrimera].map(([id, { grupo }]) => [id, grupo])).toEqual(
        [...repartoSegunda].map(([id, { grupo }]) => [id, grupo]),
      );
      expect((await idsDeGrupos()).filter((id) => !gruposPrimera.includes(id))).toEqual([]);
    });
  });

  describe('[RG6] sin bloqueos', () => {
    afterAll(ctx.cerrarTodo);

    test('ninguna sentencia LOCK TABLE, TRUNCATE ni de esquema; trabaja en varias transacciones; antes de cada COMMIT solo tiene bloqueos de fila sobre las tablas y otra conexión puede leerlas', async () => {
      const { escenario } = await prepararBaseV4();
      const revisiones = [];

      const { ejecucion, proxy } = await ejecutarReagrupar({
        rutaConfig: escenario.rutaConfig,
        proxy: {
          antesDeEnviar: async ({ texto, conexion }) => {
            if (!/^\s*commit\b/i.test(texto)) return;
            const { pid, bloqueos } = await bloqueosDeLaSesion(conexion.puertoLocalHaciaServidor);
            const lectura = await leerEnParalelo().then(
              () => 'ok',
              (error) => `falló: ${error.message}`,
            );
            revisiones.push({ pid, bloqueos, lectura });
          },
        },
      });

      expect({ codigo: ejecucion.codigo, detalle: describirEjecucion(ejecucion) }).toMatchObject({
        codigo: 0,
      });
      const textos = proxy.sentencias.map(({ texto }) => texto);
      expect(textos.filter((texto) => SENTENCIA_PROHIBIDA.test(texto))).toEqual([]);

      // "Por comercio, en transacciones cortas": al menos una transacción por cada uno de los dos
      // comercios de la suite.
      const transacciones = textos.filter((texto) =>
        /^\s*(begin|start\s+transaction)\b/i.test(texto),
      );
      expect({ transacciones: transacciones.length >= 2, textos }).toMatchObject({
        transacciones: true,
      });

      expect({ revisiones: revisiones.length > 0 }).toEqual({ revisiones: true });
      for (const revision of revisiones) {
        expect(revision.pid).not.toBeNull();
        expect(revision.bloqueos.filter(({ modo }) => !MODOS_PERMITIDOS.has(modo))).toEqual([]);
        expect(revision.lectura).toBe('ok');
      }
    });
  });

  describe('[RG7] falla a la mitad', () => {
    afterAll(ctx.cerrarTodo);

    test('la conexión se corta dentro de una transacción después de escribir → código ≠ 0, log error, ninguna publicación con grupo_id nulo; al repetir termina como en RG1', async () => {
      const { escenario } = await prepararBaseV4();

      const cortada = await ejecutarReagrupar({
        rutaConfig: escenario.rutaConfig,
        proxy: { cortarEnTransaccionTrasEscritura: true },
      });

      expect({
        cortes: cortada.proxy.cortes(),
        sentencias: cortada.proxy.sentencias.map(({ texto }) => texto),
      }).toMatchObject({ cortes: 1 });
      expect(cortada.ejecucion.codigo).not.toBe(0);
      expect({
        hayError: cortada.ejecucion.logs.some((log) => log.level === NIVEL_ERROR),
        detalle: describirEjecucion(cortada.ejecucion),
      }).toMatchObject({ hayError: true });
      expect(await publicacionesSinGrupo()).toBe(0);

      const otraVez = await ejecutarReagrupar({ rutaConfig: escenario.rutaConfig });

      expect({
        codigo: otraVez.ejecucion.codigo,
        detalle: describirEjecucion(otraVez.ejecucion),
      }).toMatchObject({ codigo: 0 });
      expect(await publicacionesSinGrupo()).toBe(0);
      expect(await gruposSinPublicaciones()).toEqual([]);
      expect(reparto(await publicacionesDe([WONG, PLAZA_VEA]))).toEqual(REPARTO_V5);
    });
  });

  describe('[RG8] configuración inválida: código ≠ 0, log error que la nombra y la base no cambia', () => {
    afterEach(ctx.cerrarTodo);

    /** Reescribe una clave del JSON de comercios del escenario. */
    function cambiarConfig(escenario, clave, valor) {
      const contenido = JSON.parse(fs.readFileSync(escenario.rutaConfig, 'utf8'));
      contenido[clave] = valor;
      fs.writeFileSync(escenario.rutaConfig, JSON.stringify(contenido, null, 2), 'utf8');
    }

    test.each([
      ['falta UMBRAL_SIMILITUD', VARIABLE_UMBRAL, { umbral: null }],
      ['UMBRAL_SIMILITUD vacía (cuenta como que falta)', VARIABLE_UMBRAL, { umbral: '' }],
      ['UMBRAL_SIMILITUD fuera de [0, 1]', VARIABLE_UMBRAL, { umbral: '1.5' }],
      [
        'terminosGenericos inválido (D3)',
        CLAVE_GENERICOS,
        { clave: CLAVE_GENERICOS, valor: 'gaseosa' },
      ],
      ['variantes inválido (D3)', CLAVE_VARIANTES, { clave: CLAVE_VARIANTES, valor: ['zero'] }],
      [
        'palabrasVacias inválida (D5)',
        CLAVE_PALABRAS_VACIAS,
        { clave: CLAVE_PALABRAS_VACIAS, valor: 'de' },
      ],
      ['marcas inválida (M6)', CLAVE_MARCAS, { clave: CLAVE_MARCAS, valor: 'Gloria' }],
    ])('%s', async (_caso, nombre, { umbral, clave, valor }) => {
      const { escenario } = await prepararBaseV4();
      if (clave) cambiarConfig(escenario, clave, valor);
      const publicacionesAntes = await fotoDePublicaciones();
      const gruposAntes = await fotoDeGrupos();

      const { ejecucion } = await ejecutarReagrupar({
        rutaConfig: escenario.rutaConfig,
        ...(umbral === undefined ? {} : { umbral }),
      });

      expect(ejecucion.codigo).not.toBe(0);
      const nombran = ejecucion.logs.filter(
        (log) => log.level === NIVEL_ERROR && JSON.stringify(log).includes(nombre),
      );
      expect({ nombran: nombran.length > 0, detalle: describirEjecucion(ejecucion) }).toMatchObject(
        { nombran: true },
      );
      expect(await fotoDePublicaciones()).toEqual(publicacionesAntes);
      expect(await fotoDeGrupos()).toEqual(gruposAntes);
    });
  });
});
