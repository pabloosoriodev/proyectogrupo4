'use strict';

/**
 * [HU-01 #2 / NO VERIFICADO] Mide el límite de peticiones y el respeto de robots.txt del scraper
 * contra la web REAL de UN comercio: Wong. Es manual, no es una prueba de Jest.
 *
 * FUERA de Jest y de CI: el `testMatch` de `jest.config.js` solo recoge `tests/unit/**`,
 * `tests/web/**` y `tests/integration/**` con `*.test.js`; este archivo vive en `tests/manual/` y
 * no se llama `*.test.js`, así que `npm run test` y `npm run test:integration` no lo ejecutan.
 *
 * Autorizado por el humano UNA vez y solo para Wong (mismo tráfico que una corrida normal del
 * scraper para un comercio: robots.txt + 5 búsquedas x 2 páginas = hasta 11 peticiones).
 *
 *   CONFIRMO_UNA_CORRIDA_WONG=si node tests/manual/medirLimiteWong.js        # corrida real
 *   node tests/manual/medirLimiteWong.js --simular                           # sin red, valida el script
 *   node tests/manual/medirLimiteWong.js --simular-429                       # sin red, prueba la parada
 *
 * Reglas que el propio script impone: una sola corrida real (deja una marca en la carpeta
 * temporal), solo el host de Wong, solo robots.txt y las 5 búsquedas configuradas, nunca más de 12
 * peticiones, SIN reintentos (SCRAPING_MAX_INTENTOS = 1) y se detiene en la primera señal de
 * bloqueo (429, 403 o 5xx) sin volver a pedir nada. No guarda respuestas de la web en el repo: solo
 * imprime el resumen de tiempos.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { procesarMensaje } = require('../../scraper/src/procesarMensaje');

const COMERCIO = Object.freeze({
  id: 1,
  slug: 'wong',
  nombre: 'Wong',
  activo: true,
  url: 'https://www.wong.pe',
  tipo: 'json',
  limitePeticionesPorSegundo: 2,
});
const BUSQUEDAS = Object.freeze(['leche', 'arroz', 'azucar', 'atun', 'aceite']);
const MAX_RESULTADOS = 100;
const USER_AGENT = 'ComparadorPreciosBot/0.1';
const TIMEOUT_MS = 10000;
const MAX_PETICIONES = 12;
const LIMITE_POR_SEGUNDO = 2;
const MARCA = path.join(os.tmpdir(), 'medicion-wong-hecha.json');

const SIMULAR = process.argv.includes('--simular') || process.argv.includes('--simular-429');
const SIMULAR_429 = process.argv.includes('--simular-429');

/** Solo lo que el encargo autoriza: robots.txt y las 5 búsquedas, páginas 0 y 50, en Wong. */
function esPeticionAutorizada(urlTexto) {
  const url = new URL(urlTexto);
  if (url.origin !== COMERCIO.url) return false;
  if (url.pathname === '/robots.txt' && url.search === '') return true;
  if (url.pathname !== '/api/catalog_system/pub/products/search') return false;
  const termino = url.searchParams.get('ft');
  const desde = url.searchParams.get('_from');
  const hasta = url.searchParams.get('_to');
  return (
    BUSQUEDAS.includes(termino) &&
    ((desde === '0' && hasta === '49') || (desde === '50' && hasta === '99'))
  );
}

const esBloqueo = (estado) => estado === 429 || estado === 403 || estado >= 500;

/** Respuestas de mentira para validar el script sin tocar la red. */
function respuestaSimulada(urlTexto, numero) {
  const url = new URL(urlTexto);
  if (SIMULAR_429 && numero === 4) return new Response('', { status: 429 });
  if (url.pathname === '/robots.txt') {
    return new Response('User-agent: *\nDisallow: /checkout\nDisallow: /*?map=\n', { status: 200 });
  }
  const desde = Number(url.searchParams.get('_from'));
  const productos = Array.from({ length: 50 }, (_, i) => ({
    productName: `Producto simulado ${url.searchParams.get('ft')} ${desde + i}`,
    brand: 'Simulada',
    link: `https://www.wong.pe/simulado-${url.searchParams.get('ft')}-${desde + i}/p`,
    categories: ['/Despensa/'],
    items: [
      {
        sellers: [
          {
            sellerDefault: true,
            commertialOffer: { Price: 5, ListPrice: 6, IsAvailable: true },
          },
        ],
      },
    ],
  }));
  return new Response(JSON.stringify(productos), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** `fetch` que registra { ms relativo, url, estado } y corta en cuanto algo no está autorizado. */
function crearFetchRegistrador(registro, estado) {
  let inicio = null;
  return async (url, opciones) => {
    if (estado.detenido) {
      throw new Error(`Detenido (${estado.motivo}): no se piden más páginas`);
    }
    if (!esPeticionAutorizada(url)) {
      estado.detenido = true;
      estado.motivo = `petición fuera de lo autorizado: ${url}`;
      throw new Error(estado.motivo);
    }
    if (registro.length >= MAX_PETICIONES) {
      estado.detenido = true;
      estado.motivo = `más de ${MAX_PETICIONES} peticiones`;
      throw new Error(estado.motivo);
    }
    if (opciones?.headers?.['User-Agent'] !== USER_AGENT) {
      estado.detenido = true;
      estado.motivo = 'User-Agent distinto del autorizado';
      throw new Error(estado.motivo);
    }
    const ahora = performance.now();
    inicio ??= ahora;
    const fila = { ms: Math.round((ahora - inicio) * 10) / 10, url, estado: null };
    registro.push(fila);
    const respuesta = SIMULAR
      ? respuestaSimulada(url, registro.length)
      : await fetch(url, opciones);
    fila.estado = respuesta.status;
    if (esBloqueo(respuesta.status)) {
      estado.detenido = true;
      estado.motivo = `señal de bloqueo: HTTP ${respuesta.status} en ${url}`;
    }
    if (new URL(url).pathname === '/robots.txt') {
      // Se conserva solo en memoria para evaluar las rutas; nunca se escribe en el repo.
      estado.robotsTexto = await respuesta.clone().text();
    }
    return respuesta;
  };
}

/** Máximo de peticiones en cualquier ventana deslizante [t, t + 1000 ms). */
function maximoEnVentana(tiempos, ventanaMs = 1000) {
  let maximo = 0;
  for (const t of tiempos) {
    maximo = Math.max(maximo, tiempos.filter((u) => u >= t && u < t + ventanaMs).length);
  }
  return maximo;
}

/** Reglas de robots.txt (RFC 9309), evaluadas aquí sin usar el código del scraper. */
function evaluarRobots(texto, userAgent) {
  const token = userAgent.split(/[/\s]/)[0].toLowerCase();
  const grupos = [];
  let actual = null;
  for (const cruda of texto.split(/\r?\n/)) {
    const linea = cruda.replace(/#.*$/, '').trim();
    const i = linea.indexOf(':');
    if (i === -1) continue;
    const campo = linea.slice(0, i).trim().toLowerCase();
    const valor = linea.slice(i + 1).trim();
    if (campo === 'user-agent') {
      if (!actual || actual.reglas.length > 0) {
        actual = { agentes: [], reglas: [] };
        grupos.push(actual);
      }
      actual.agentes.push(valor.toLowerCase());
    } else if ((campo === 'allow' || campo === 'disallow') && actual && valor !== '') {
      actual.reglas.push({ permitir: campo === 'allow', patron: valor });
    }
  }
  const propios = grupos.filter((g) => g.agentes.includes(token));
  const aplicables = propios.length > 0 ? propios : grupos.filter((g) => g.agentes.includes('*'));
  const reglas = aplicables.flatMap((g) => g.reglas);
  const coincide = (patron, ruta) => {
    const anclado = patron.endsWith('$');
    const cuerpo = (anclado ? patron.slice(0, -1) : patron)
      .split('*')
      .map((parte) => parte.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*');
    return new RegExp(`^${cuerpo}${anclado ? '$' : ''}`).test(ruta);
  };
  return {
    grupo: propios.length > 0 ? token : aplicables.length > 0 ? '*' : 'ninguno',
    reglas: reglas.length,
    veredicto(ruta) {
      let ganadora = null;
      for (const regla of reglas) {
        if (!coincide(regla.patron, ruta)) continue;
        if (
          !ganadora ||
          regla.patron.length > ganadora.patron.length ||
          (regla.patron.length === ganadora.patron.length && regla.permitir)
        ) {
          ganadora = regla;
        }
      }
      return { permitida: ganadora ? ganadora.permitir : true, regla: ganadora };
    },
  };
}

function resumir(registro, estado, resultado, dlq) {
  const tiempos = registro.map(({ ms }) => ms);
  const estados = {};
  for (const { estado: e } of registro) estados[e] = (estados[e] ?? 0) + 1;
  const robotsPrimero = registro.length > 0 && new URL(registro[0].url).pathname === '/robots.txt';
  const robots =
    estado.robotsTexto === undefined ? null : evaluarRobots(estado.robotsTexto, USER_AGENT);
  const rutas = registro
    .filter(({ url }) => new URL(url).pathname !== '/robots.txt')
    .map(({ url }) => {
      const u = new URL(url);
      const ruta = `${u.pathname}${u.search}`;
      const { permitida, regla } = robots
        ? robots.veredicto(ruta)
        : { permitida: null, regla: null };
      return {
        ruta,
        permitida,
        reglaGanadora: regla ? `${regla.permitir ? 'Allow' : 'Disallow'}: ${regla.patron}` : null,
      };
    });
  const diferencias = tiempos.slice(1).map((t, i) => Math.round((t - tiempos[i]) * 10) / 10);
  return {
    modo: SIMULAR ? (SIMULAR_429 ? 'simulado-429' : 'simulado') : 'REAL',
    comercio: COMERCIO.slug,
    userAgent: USER_AGENT,
    peticiones: registro.length,
    estadosHttp: estados,
    senalesDeBloqueo: registro.filter(({ estado: e }) => esBloqueo(e)).length,
    detenidoPor: estado.motivo ?? null,
    maxPeticionesEnVentanaDe1000ms: maximoEnVentana(tiempos),
    limiteEsperado: LIMITE_POR_SEGUNDO,
    cumpleLimite: maximoEnVentana(tiempos) <= LIMITE_POR_SEGUNDO,
    separacionMinimaMs: diferencias.length ? Math.min(...diferencias) : null,
    duracionTotalMs: tiempos.length ? tiempos[tiempos.length - 1] : 0,
    robotsTxtPrimero: robotsPrimero,
    robotsTxt: robots && { grupoAplicado: robots.grupo, reglasDelGrupo: robots.reglas },
    rutasPedidas: rutas.length,
    rutasProhibidasPorRobots: rutas.filter((r) => r.permitida === false),
    rutasSinPoderEvaluar: rutas.filter((r) => r.permitida === null).length,
    reglasGanadorasDistintas: [...new Set(rutas.map((r) => r.reglaGanadora))],
    resultadoScraper: resultado,
    entradasDlq: dlq,
    tiemposMs: registro.map(({ ms, url, estado: e }) => ({
      ms,
      ruta: (() => {
        const u = new URL(url);
        return `${u.pathname}${u.search}`;
      })(),
      estado: e,
    })),
  };
}

async function main() {
  if (!SIMULAR) {
    if (process.env.CONFIRMO_UNA_CORRIDA_WONG !== 'si') {
      throw new Error('Corrida real sin confirmar: define CONFIRMO_UNA_CORRIDA_WONG=si');
    }
    if (fs.existsSync(MARCA)) {
      throw new Error(
        `Ya hay una corrida real hecha (${MARCA}): no se repite sin orden del humano`,
      );
    }
  }
  const registro = [];
  const estado = { detenido: false, motivo: null, robotsTexto: undefined };
  const dlq = [];
  const logs = [];
  const logger = {
    child: () => logger,
    info: (mensaje, datos) => logs.push({ nivel: 'info', mensaje, datos }),
    warn: (mensaje, datos) => logs.push({ nivel: 'warn', mensaje, datos }),
    error: (mensaje, datos) => logs.push({ nivel: 'error', mensaje, datos }),
    serializeError: (error) => ({ message: error.message }),
  };
  const deps = {
    repositorio: {
      guardarPublicaciones: async () => ({ gruposCreados: 0, publicacionesAgrupadas: 0 }),
    },
    dlq: { publicar: async (entrada) => dlq.push(entrada) },
    logger,
    fetchImpl: crearFetchRegistrador(registro, estado),
    agrupacion: { umbral: 0.6 },
  };
  const mensaje = {
    ejecucionId: 'verificacion-hu01-wong',
    comercio: COMERCIO,
    busquedas: [...BUSQUEDAS],
    maxResultadosPorBusqueda: MAX_RESULTADOS,
    diccionarios: {},
  };
  // Sin reintentos: una petición fallida no se repite (regla de la tarea: ante un bloqueo, parar).
  const scraping = { userAgent: USER_AGENT, timeoutMs: TIMEOUT_MS, maxIntentos: 1 };

  if (!SIMULAR) fs.writeFileSync(MARCA, JSON.stringify({ inicio: new Date().toISOString() }));
  const resultado = await procesarMensaje({ mensaje, scraping, deps });
  const resumen = resumir(registro, estado, resultado, dlq);
  resumen.avisosYErroresDelScraper = logs
    .filter(({ nivel }) => nivel !== 'info')
    .map(({ nivel, mensaje: m, datos }) => ({ nivel, mensaje: m, motivo: datos?.motivo }));
  process.stdout.write(`${JSON.stringify(resumen, null, 2)}\n`);
  process.exitCode = estado.detenido || resultado.estado !== 'ok' ? 2 : 0;
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
