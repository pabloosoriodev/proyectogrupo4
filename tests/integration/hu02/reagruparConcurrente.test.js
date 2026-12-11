'use strict';

/**
 * [HU-02 #2 / NO VERIFICADO] `db:reagrupar` (`reagrupar`) y el scraper (`guardarPublicaciones`)
 * EJECUTÁNDOSE A LA VEZ, solo en `comparador_test` local. Nunca contra AWS ni `comparador_dev`.
 *
 * El contrato (RG6, RG7) no dice qué pasa si corren juntos; la mitigación vigente es "no
 * ejecutarlo mientras scrapea". Esta suite mide qué pasa de verdad y exige tres cosas:
 *   (1) ninguno se queda esperando para siempre ni hay deadlock;
 *   (2) el resultado final es consistente (cada publicación en un grupo, sin grupos huérfanos ni
 *       duplicados) y equivalente a ejecutarlos uno tras otro en algún orden;
 *   (3) si uno pospone al otro, lo hace sin errores y sin dejar datos a medias.
 *
 * Los dos lados se llaman como los llaman el scraper y `db/reagrupar.js` (mismos módulos, una
 * conexión por lado). La clave del bloqueo de aplicación (7300201) es la de `agrupar.js`: se usa
 * solo para ocupar el bloqueo desde fuera y simular "el otro lado lo tiene".
 *
 * Muta `comparador_test` (borra y recrea las filas de wong, plaza-vea y metro, como las demás
 * suites de HU-02). Las conexiones llevan `application_name` propio para poder cortarlas si algo
 * se cuelga sin tocar nada más.
 */

const { Pool, Client } = require('pg');
const { configuracionBase, conBase } = require('../../helpers/baseHu01');
const { partirDeBaseLimpiaHu02 } = require('../../helpers/baseHu02');
const { reparto, sembrarGruposV4, publicacionesDe } = require('../../helpers/reagruparHu02');
const { COMERCIOS, BASE_DE_PRUEBAS } = require('../../fixtures/hu01/contratoHu01');
const { CONFIG_INICIAL, UMBRAL_INICIAL } = require('../../fixtures/hu02/contratoHu02');
const { crearRepositorio } = require('../../../scraper/src/repositorio');
const { crearAnalizador } = require('../../../scraper/src/agrupacion/normalizar');
const { reagrupar } = require('../../../scraper/src/agrupacion/reagrupar');

jest.setTimeout(240000);

const APP_NAME = 'hu02-reagrupar-concurrente';
const CLAVE_BLOQUEO_AGRUPACION = '7300201'; // la de scraper/src/agrupacion/agrupar.js
const TOPE_MS = 20000; // más que esto = "se bloqueó para siempre"
const RONDAS_AZAR = 8;

const WONG = COMERCIOS.wong.slug;
const PLAZA_VEA = COMERCIOS.plazaVea.slug;
const METRO = COMERCIOS.metro.slug;
const ANALIZADOR = crearAnalizador(CONFIG_INICIAL);
const AGRUPACION = Object.freeze({ umbral: Number(UMBRAL_INICIAL), diccionarios: CONFIG_INICIAL });

/** Corta antes de tocar nada si la conexión no es el PostgreSQL local de pruebas. */
function exigirBaseLocalDePruebas() {
  const { host, database } = configuracionBase();
  if (!['localhost', '127.0.0.1', '::1'].includes(host) || database !== BASE_DE_PRUEBAS) {
    throw new Error(
      `Se niega a correr: host=${host} base=${database} (solo local/${BASE_DE_PRUEBAS})`,
    );
  }
}

const PRODUCTOS = Object.freeze({
  [WONG]: [
    { nombre: 'Torta Tres Leches 6 Porciones', marca: 'Cuisine & Co' },
    { nombre: 'Origens Comida para Gatos Filete de Atún con Corvina Lata 85 g', marca: 'Origens' },
    { nombre: 'Filete de Atún Primor 140g', marca: 'Primor' },
    { nombre: 'Leche Light sin Lactosa UHT LAIVE Bolsa 800ml', marca: 'Laive' },
  ],
  [PLAZA_VEA]: [
    { nombre: 'Torta Tres Leches 10 Porciones', marca: 'Cuisine & Co' },
    { nombre: 'Origens Comida para Gatos Filete de Atún Lata 85 g', marca: 'Origens' },
    { nombre: 'Filete Atún Primor 140g', marca: 'Primor' },
    { nombre: 'Leche UHT Light Laive Sin Lactosa Bolsa 800ml', marca: 'Laive' },
  ],
  // Lo que trae la corrida del scraper mientras se reagrupa: las mismas tortas y latas de las
  // otras tiendas más un producto nuevo.
  [METRO]: [
    { nombre: 'Torta Tres Leches 10 Porciones', marca: 'Cuisine & Co' },
    { nombre: 'Origens Comida para Gatos Filete de Atún Lata 85 g', marca: 'Origens' },
    { nombre: 'Filete de Atún Primor 140g', marca: 'Primor' },
    { nombre: 'Aceite Vegetal Primor Botella 1L', marca: 'Primor' },
  ],
});

const productosDe = (slug) =>
  PRODUCTOS[slug].map(({ nombre, marca }, i) => ({
    nombreOriginal: nombre,
    marca,
    categoriaOrigen: '/Despensa/',
    url: `https://${slug}.prueba.local/hu02-concurrente-${i}/p`,
    precioRegular: 10 + i,
    precioOferta: null,
    fechaCaptura: new Date('2026-12-10T12:00:00Z'),
  }));

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Rechaza si la promesa no termina en `ms`: así "para siempre" se ve como un fallo, no un cuelgue. */
function conTope(promesa, ms, etiqueta) {
  let temporizador;
  const tope = new Promise((_, rechazar) => {
    temporizador = setTimeout(
      () => rechazar(new Error(`BLOQUEADO: ${etiqueta} no terminó en ${ms} ms`)),
      ms,
    );
  });
  return Promise.race([promesa, tope]).finally(() => clearTimeout(temporizador));
}

/** Resultado de una promesa sin dejar que un rechazo suelto tumbe la suite. */
function resultadoDe(promesa) {
  const inicio = Date.now();
  return promesa.then(
    (valor) => ({ ok: true, valor, ms: Date.now() - inicio }),
    (error) => ({ ok: false, error, ms: Date.now() - inicio }),
  );
}

let pools = [];
function nuevoPool() {
  const pool = new Pool({ ...configuracionBase(), application_name: APP_NAME, max: 1 });
  pool.on('error', () => {});
  // Un corte a propósito (cortarSesionesDeLaSuite) no debe tumbar la suite con un 'error' sin oyente.
  pool.on('connect', (cliente) => cliente.on('error', () => {}));
  pools.push(pool);
  return pool;
}

/** Corta las sesiones de esta suite (solo las que llevan su `application_name`). */
function cortarSesionesDeLaSuite() {
  return conBase((cliente) =>
    cliente.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
        WHERE application_name = $1 AND pid <> pg_backend_pid()`,
      [APP_NAME],
    ),
  );
}

async function cerrarPools() {
  const abiertos = pools;
  pools = [];
  await Promise.all(abiertos.map((pool) => pool.end().catch(() => {})));
}

/** Estado de partida: wong y plaza-vea guardados con la regla v5, y las tortas y latas juntas como en la v4. */
async function prepararBase({ conMetroGuardado }) {
  await partirDeBaseLimpiaHu02();
  const pool = nuevoPool();
  const repositorio = crearRepositorio(pool);
  const comercios = Object.values(COMERCIOS).map(({ slug, nombre }) => ({
    slug,
    nombre,
    activo: true,
  }));
  const ids = await repositorio.guardarComercios(comercios);
  const slugs = conMetroGuardado ? [WONG, PLAZA_VEA, METRO] : [WONG, PLAZA_VEA];
  for (const slug of slugs) {
    await repositorio.guardarPublicaciones(ids.get(slug), productosDe(slug), AGRUPACION);
  }
  await pool.end();
  pools = pools.filter((p) => p !== pool);

  const publicaciones = await publicacionesDe(slugs);
  const idDe = (slug, nombre) =>
    publicaciones.find((p) => p.slug === slug && p.nombre === nombre).id;
  const conjuntos = [
    [idDe(WONG, PRODUCTOS[WONG][0].nombre), idDe(PLAZA_VEA, PRODUCTOS[PLAZA_VEA][0].nombre)],
    [idDe(WONG, PRODUCTOS[WONG][1].nombre), idDe(PLAZA_VEA, PRODUCTOS[PLAZA_VEA][1].nombre)],
  ];
  if (conMetroGuardado) {
    // Las tortas de plaza-vea y metro quedan juntas con la de wong, como las dejaba la v4: la
    // reagrupación tiene que mover filas de metro, justo las que la corrida del scraper reescribe.
    conjuntos[0].push(idDe(METRO, PRODUCTOS[METRO][0].nombre));
  }
  await sembrarGruposV4(conjuntos);
  return ids;
}

/** Los dos lados, cada uno con su conexión y su pool de una conexión (como en producción). */
function crearLados(idsComercio) {
  const poolScraper = nuevoPool();
  const poolReagrupar = nuevoPool();
  const repositorio = crearRepositorio(poolScraper);
  return {
    guardarMetro: () =>
      repositorio.guardarPublicaciones(idsComercio.get(METRO), productosDe(METRO), AGRUPACION),
    reagrupar: () =>
      reagrupar({ pool: poolReagrupar, analizador: ANALIZADOR, umbral: AGRUPACION.umbral }),
    poolReagrupar,
  };
}

const lecturaDeReparto = async () => reparto(await publicacionesDe([WONG, PLAZA_VEA, METRO]));

/** Consistencia de la base (punto 2): sin publicaciones sin grupo, grupos vacíos ni grupos duplicados. */
async function revisarConsistencia() {
  return conBase(async (cliente) => {
    const { rows: sinGrupo } = await cliente.query(
      'SELECT id::text FROM publicacion WHERE grupo_id IS NULL',
    );
    const { rows: vacios } = await cliente.query(
      `SELECT g.id::text FROM producto_grupo g
        WHERE NOT EXISTS (SELECT 1 FROM publicacion p WHERE p.grupo_id = g.id)`,
    );
    const { rows: duplicados } = await cliente.query(
      `SELECT marca_normalizada, tamano_valor::text, tamano_unidad, multiplo, variantes,
              resto_normalizado, count(*)::int AS grupos
         FROM producto_grupo
        GROUP BY 1, 2, 3, 4, 5, 6 HAVING count(*) > 1`,
    );
    const { rows: huerfanas } = await cliente.query(
      `SELECT p.id::text FROM publicacion p
        WHERE p.grupo_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM producto_grupo g WHERE g.id = p.grupo_id)`,
    );
    return { sinGrupo, vacios, duplicados, huerfanas };
  });
}

const CONSISTENTE = { sinGrupo: [], vacios: [], duplicados: [], huerfanas: [] };
/** Lo mínimo que nunca debe romperse, sea cual sea el orden en que terminaron (sin grupos duplicados). */
const sinDatosAMedias = ({ sinGrupo, vacios, huerfanas }) => ({ sinGrupo, vacios, huerfanas });
const ESTRUCTURA_OK = { sinGrupo: [], vacios: [], huerfanas: [] };

/** Repartos que da ejecutarlos uno tras otro, en cada orden, desde la misma base de partida. */
async function repartosSecuenciales({ conMetroGuardado }) {
  const resultado = {};
  for (const orden of ['scraper-luego-reagrupar', 'reagrupar-luego-scraper']) {
    const ids = await prepararBase({ conMetroGuardado });
    const lados = crearLados(ids);
    if (orden === 'scraper-luego-reagrupar') {
      await lados.guardarMetro();
      await lados.reagrupar();
    } else {
      await lados.reagrupar();
      await lados.guardarMetro();
    }
    resultado[orden] = await lecturaDeReparto();
    expect(await revisarConsistencia()).toEqual(CONSISTENTE);
    await cerrarPools();
  }
  return resultado;
}

/** Dónde está cada sesión de la suite: qué consulta, si espera un bloqueo y a quién. */
function estadoDeSesiones() {
  return conBase(async (cliente) => {
    const { rows } = await cliente.query(
      `SELECT pid, state, wait_event_type, wait_event, pg_blocking_pids(pid) AS bloqueada_por,
              left(regexp_replace(query, '[[:space:]]+', ' ', 'g'), 110) AS consulta
         FROM pg_stat_activity WHERE application_name = $1 AND pid <> pg_backend_pid() ORDER BY pid`,
      [APP_NAME],
    );
    return rows;
  });
}

const aTexto = (valor) => JSON.stringify(valor);

describe('[HU-02 #2] reagrupar y guardarPublicaciones a la vez (comparador_test local)', () => {
  beforeAll(async () => {
    exigirBaseLocalDePruebas();
    // Nada de esto corre si la base no es la de pruebas: lo comprueba también el servidor.
    await conBase(async (cliente) => {
      const { rows } = await cliente.query('SELECT current_database() AS base');
      if (rows[0].base !== BASE_DE_PRUEBAS) throw new Error(`Base inesperada: ${rows[0].base}`);
    });
  });

  afterEach(async () => {
    await cortarSesionesDeLaSuite().catch(() => {});
    await cerrarPools();
  });

  afterAll(async () => {
    await partirDeBaseLimpiaHu02().catch(() => {});
  });

  test('[sanidad] la prueba falla sin tocar nada si la base no es local y comparador_test', () => {
    const anterior = process.env.DB_HOST;
    process.env.DB_HOST = 'base.rds.amazonaws.com';
    try {
      expect(() => exigirBaseLocalDePruebas()).toThrow(/Se niega a correr/);
    } finally {
      if (anterior === undefined) delete process.env.DB_HOST;
      else process.env.DB_HOST = anterior;
    }
  });

  describe('con el bloqueo de la agrupación ocupado por un tercero', () => {
    async function ocuparBloqueo() {
      const cliente = new Client({ ...configuracionBase(), application_name: APP_NAME });
      cliente.on('error', () => {});
      await cliente.connect();
      await cliente.query('BEGIN');
      await cliente.query('SELECT pg_advisory_xact_lock($1::bigint)', [CLAVE_BLOQUEO_AGRUPACION]);
      return cliente;
    }

    test('[1, 3] ambos esperan sin error y sin escribir nada; al soltarlo terminan los dos sin deadlock', async () => {
      const ids = await prepararBase({ conMetroGuardado: false });
      const antes = await lecturaDeReparto();
      const lados = crearLados(ids);
      const tercero = await ocuparBloqueo();

      const scraper = resultadoDe(conTope(lados.guardarMetro(), TOPE_MS, 'guardarPublicaciones'));
      const reagrupacion = resultadoDe(conTope(lados.reagrupar(), TOPE_MS, 'reagrupar'));
      await esperar(2000);

      // Mientras esperan: ninguno terminó, ninguno escribió, y la espera es por sondeo
      // (pg_try_advisory_xact_lock), no una espera del servidor: no hay sesiones en `Lock`.
      const durante = await conBase(async (cliente) => {
        const { rows: esperas } = await cliente.query(
          `SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE application_name = $1 AND wait_event_type = 'Lock'`,
          [APP_NAME],
        );
        const { rows: advisorySinConceder } = await cliente.query(
          "SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted",
        );
        return { esperas: esperas[0].n, advisorySinConceder: advisorySinConceder[0].n };
      });
      expect(durante).toEqual({ esperas: 0, advisorySinConceder: 0 });
      expect(await lecturaDeReparto()).toEqual(antes); // nada a medias visible desde fuera
      expect(await publicacionesDe([METRO])).toEqual([]); // el upsert del scraper no está confirmado

      await tercero.query('COMMIT');
      await tercero.end();

      const [rs, rr] = await Promise.all([scraper, reagrupacion]);
      console.info(
        aTexto({
          caso: 'bloqueo-ocupado-luego-liberado',
          scraper: { ok: rs.ok, ms: rs.ms, valor: rs.valor, error: rs.error?.message },
          reagrupar: { ok: rr.ok, ms: rr.ms, valor: rr.valor, error: rr.error?.message },
        }),
      );
      expect({ ok: rs.ok, error: rs.error?.message }).toEqual({ ok: true, error: undefined });
      expect({ ok: rr.ok, error: rr.error?.message }).toEqual({ ok: true, error: undefined });
      expect(sinDatosAMedias(await revisarConsistencia())).toEqual(ESTRUCTURA_OK);
      expect((await publicacionesDe([METRO])).length).toBe(PRODUCTOS[METRO].length);
    });

    test('[1] si quien tiene el bloqueo muere (cae la conexión sin COMMIT), los dos terminan igual', async () => {
      const ids = await prepararBase({ conMetroGuardado: false });
      const lados = crearLados(ids);
      const tercero = await ocuparBloqueo();

      const scraper = resultadoDe(conTope(lados.guardarMetro(), TOPE_MS, 'guardarPublicaciones'));
      const reagrupacion = resultadoDe(conTope(lados.reagrupar(), TOPE_MS, 'reagrupar'));
      await esperar(1000);
      tercero.connection.stream.destroy(); // cierre brusco, sin COMMIT ni ROLLBACK

      const [rs, rr] = await Promise.all([scraper, reagrupacion]);
      expect({ scraper: rs.ok, reagrupar: rr.ok }).toEqual({ scraper: true, reagrupar: true });
      expect(sinDatosAMedias(await revisarConsistencia())).toEqual(ESTRUCTURA_OK);
    });

    test('[1, 3] si el bloqueo no se suelta nunca, ninguno falla ni avisa: sigue esperando (se mide, no se arregla)', async () => {
      const ids = await prepararBase({ conMetroGuardado: false });
      const lados = crearLados(ids);
      const tercero = await ocuparBloqueo();
      const espera = 6000;

      const scraper = resultadoDe(conTope(lados.guardarMetro(), espera, 'guardarPublicaciones'));
      const reagrupacion = resultadoDe(conTope(lados.reagrupar(), espera, 'reagrupar'));
      const [rs, rr] = await Promise.all([scraper, reagrupacion]);
      console.info(
        aTexto({
          caso: 'bloqueo-nunca-liberado',
          esperaMs: espera,
          scraper: rs.ok ? 'terminó' : rs.error.message,
          reagrupar: rr.ok ? 'terminó' : rr.error.message,
        }),
      );
      // Documenta el comportamiento: no hay límite de espera propio. Ninguno rechaza con un error
      // claro en esos 6 s (lo que vence es el tope de la prueba).
      expect(rs.ok).toBe(false);
      expect(rs.error.message).toMatch(/^BLOQUEADO:/);
      expect(rr.ok).toBe(false);
      expect(rr.error.message).toMatch(/^BLOQUEADO:/);

      await tercero.end().catch(() => {});
    });
  });

  describe('el scraper reescribe filas que reagrupar mueve', () => {
    test('[1] con el bloqueo ocupado, el scraper (filas de metro ya guardadas) y reagrupar compiten al liberarlo: ninguna ronda se cuelga', async () => {
      const rondas = [];
      for (let ronda = 1; ronda <= 10; ronda += 1) {
        const ids = await prepararBase({ conMetroGuardado: true });
        const lados = crearLados(ids);
        const tercero = new Client({ ...configuracionBase(), application_name: APP_NAME });
        tercero.on('error', () => {});
        await tercero.connect();
        await tercero.query('BEGIN');
        await tercero.query('SELECT pg_advisory_xact_lock($1::bigint)', [CLAVE_BLOQUEO_AGRUPACION]);
        // El scraper hace su UPSERT de las filas de metro (queda con ellas tomadas) y espera el
        // bloqueo; reagrupar lee y espera también. Se alterna quién llega primero y se suelta el
        // bloqueo con un desfase al azar para que ganen los dos lados en distintas rondas.
        const arranque = {
          scraper: () => resultadoDe(conTope(lados.guardarMetro(), 8000, 'guardarPublicaciones')),
          reagrupar: () => resultadoDe(conTope(lados.reagrupar(), 8000, 'reagrupar')),
        };
        const orden = ronda % 2 === 0 ? ['scraper', 'reagrupar'] : ['reagrupar', 'scraper'];
        const promesas = {};
        const terminaron = [];
        for (const lado of orden) {
          promesas[lado] = arranque[lado]().then((resultado) => {
            terminaron.push(lado);
            return resultado;
          });
          await esperar(300);
        }
        await esperar(Math.floor(Math.random() * 50));
        await tercero.query('COMMIT');
        await tercero.end();
        const [resScraper, resReagrupar] = await Promise.all([
          promesas.scraper,
          promesas.reagrupar,
        ]);
        const resumen = {
          ronda,
          llegoPrimero: orden[0],
          terminoPrimero: terminaron[0],
          scraper: { ok: resScraper.ok, ms: resScraper.ms, error: resScraper.error?.message },
          reagrupar: {
            ok: resReagrupar.ok,
            resumen: resReagrupar.valor,
            ms: resReagrupar.ms,
            error: resReagrupar.error?.message,
          },
        };
        if (!resScraper.ok || !resReagrupar.ok) {
          resumen.sesiones = await estadoDeSesiones(); // dónde se quedó cada una, antes de cortarlas
          await cortarSesionesDeLaSuite().catch(() => {});
        }
        rondas.push(resumen);
        await cerrarPools();
      }
      console.info(aTexto({ caso: 'filas-compartidas-con-bloqueo-ocupado', rondas }));
      expect(rondas.filter((r) => !r.scraper.ok || !r.reagrupar.ok)).toEqual([]);
    });
  });

  describe('ejecutados realmente a la vez', () => {
    test('[2] reagrupar lee, el scraper confirma una corrida completa y reagrupar sigue: queda equivalente a algún orden secuencial', async () => {
      const secuenciales = await repartosSecuenciales({ conMetroGuardado: false });

      const ids = await prepararBase({ conMetroGuardado: false });
      const lados = crearLados(ids);
      // Intercala sin azar: el scraper confirma justo después de que reagrupar leyó las
      // publicaciones y antes de que aplique nada (la ventana de lectura puede durar minutos con
      // la base real).
      const consultaOriginal = lados.poolReagrupar.query.bind(lados.poolReagrupar);
      let intercalado = null;
      lados.poolReagrupar.query = async (...argumentos) => {
        const resultado = await consultaOriginal(...argumentos);
        if (
          intercalado === null &&
          /FROM publicacion\s+ORDER BY comercio_id, id/.test(argumentos[0])
        ) {
          intercalado = await resultadoDe(
            conTope(lados.guardarMetro(), TOPE_MS, 'guardarPublicaciones'),
          );
        }
        return resultado;
      };
      const rr = await resultadoDe(conTope(lados.reagrupar(), TOPE_MS, 'reagrupar'));
      expect(intercalado).not.toBeNull();
      expect({ scraper: intercalado.ok, reagrupar: rr.ok }).toEqual({
        scraper: true,
        reagrupar: true,
      });

      const final = await lecturaDeReparto();
      const consistencia = await revisarConsistencia();
      console.info(
        aTexto({
          caso: 'scraper-confirma-entre-la-lectura-y-la-aplicacion',
          final,
          scraperLuegoReagrupar: secuenciales['scraper-luego-reagrupar'],
          reagruparLuegoScraper: secuenciales['reagrupar-luego-scraper'],
          consistencia,
        }),
      );
      expect(consistencia).toEqual(CONSISTENTE);
      expect([
        aTexto(secuenciales['scraper-luego-reagrupar']),
        aTexto(secuenciales['reagrupar-luego-scraper']),
      ]).toContain(aTexto(final));
    });

    test(`[1, 2, 3] ${RONDAS_AZAR} rondas con arranque simultáneo y desfases al azar, con el scraper reescribiendo filas que reagrupar mueve: ninguna se cuelga y todas quedan equivalentes a algún orden secuencial`, async () => {
      const secuenciales = await repartosSecuenciales({ conMetroGuardado: true });
      const validos = [
        aTexto(secuenciales['scraper-luego-reagrupar']),
        aTexto(secuenciales['reagrupar-luego-scraper']),
      ];
      const rondas = [];
      for (let ronda = 1; ronda <= RONDAS_AZAR; ronda += 1) {
        const ids = await prepararBase({ conMetroGuardado: true });
        const lados = crearLados(ids);
        const desfase = Math.floor(Math.random() * 80);
        const primero = ronda % 2 === 0 ? 'scraper' : 'reagrupar';
        const arrancar = (lado, funcion) =>
          lado === primero ? funcion() : esperar(desfase).then(funcion);
        const rs = resultadoDe(
          conTope(arrancar('scraper', lados.guardarMetro), TOPE_MS, 'guardarPublicaciones'),
        );
        const rr = resultadoDe(
          conTope(arrancar('reagrupar', lados.reagrupar), TOPE_MS, 'reagrupar'),
        );
        const [resScraper, resReagrupar] = await Promise.all([rs, rr]);
        const resumen = {
          ronda,
          desfaseMs: desfase,
          primero,
          scraper: { ok: resScraper.ok, ms: resScraper.ms, error: resScraper.error?.message },
          reagrupar: {
            ok: resReagrupar.ok,
            ms: resReagrupar.ms,
            error: resReagrupar.error?.message,
          },
        };
        if (!resScraper.ok || !resReagrupar.ok) {
          // Libera lo colgado antes de seguir o de fallar, y deja la evidencia.
          await cortarSesionesDeLaSuite().catch(() => {});
          rondas.push({ ...resumen, equivalente: null, consistencia: null });
          continue;
        }
        const final = await lecturaDeReparto();
        resumen.equivalente = validos.includes(aTexto(final));
        resumen.consistencia = await revisarConsistencia();
        rondas.push(resumen);
        await cerrarPools();
      }
      console.info(aTexto({ caso: 'rondas-al-azar', rondas }));
      const colgadas = rondas.filter((r) => !r.scraper.ok || !r.reagrupar.ok);
      expect(colgadas).toEqual([]);
      expect(rondas.filter((r) => r.equivalente === false)).toEqual([]);
      expect(rondas.filter((r) => aTexto(r.consistencia) !== aTexto(CONSISTENTE))).toEqual([]);
    });
  });
});
