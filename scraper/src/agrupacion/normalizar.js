// Normalización y claves de agrupación de HU-02 (contrato HU-02, secciones N, M y D; ADR-0005).
// Es lógica pura: no toca la base ni la red. Los diccionarios (marcas, términos genéricos y
// variantes) llegan por configuración; aquí no hay ninguno escrito (casos D4 e I7).

// Equivalencias de unidades (decisión 2): se escribe -> [unidad base, factor].
const UNIDADES = new Map([
  ...['l', 'lt', 'lts', 'litro', 'litros'].map((u) => [u, ['ml', 1000]]),
  ...['ml', 'cc'].map((u) => [u, ['ml', 1]]),
  ...['kg', 'kgs', 'kilo', 'kilos'].map((u) => [u, ['g', 1000]]),
  ...['g', 'gr', 'grs', 'gramo', 'gramos'].map((u) => [u, ['g', 1]]),
  ...['u', 'un', 'und', 'unid', 'unidad', 'unidades'].map((u) => [u, ['u', 1]]),
]);

const NUMERO = String.raw`\d+(?:[.,]\d+)?`;
const UNIDAD = [...UNIDADES.keys()].sort((a, b) => b.length - a.length).join('|');
const TAMANO = `(${NUMERO})\\s*(${UNIDAD})(?![a-z])`;

// Decisión 17: `N x <tamaño>` (con "pack" opcional delante), `pack N` y `xN`.
const MULTIPAQUETE_CON_TAMANO = new RegExp(
  String.raw`(?:\bpack\s*)?(?<![\d.,])(\d+)\s*x\s*${TAMANO}`,
);
const MULTIPAQUETE_PACK = /\bpack\s*(\d+)(?![\d.,]*\d)/;
const MULTIPAQUETE_X = new RegExp(
  String.raw`(?<![a-z\d])x\s*(\d+)(?!\d|[.,]\d|\s*(?:${UNIDAD})(?![a-z]))`,
);
const TAMANO_SUELTO = new RegExp(String.raw`(?<![\d.,])${TAMANO}`);

// Sin mayúsculas ni tildes (la ñ pasa a n: "Costeño" -> "costeno").
function sinTildes(texto) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

// Decisión 3: minúsculas, sin tildes, signos como espacio, espacios colapsados y recortados.
function limpiar(texto) {
  return sinTildes(texto)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function aTamano(numero, unidad) {
  const [unidadBase, factor] = UNIDADES.get(unidad);
  const valor = Number.parseFloat(numero.replace(',', '.')) * factor;
  return { tamanoValor: Math.round(valor * 1000) / 1000, tamanoUnidad: unidadBase };
}

// Separa multipaquete y tamaño del texto (ya en minúsculas y sin tildes, con signos). Devuelve el
// texto sin esas partes. "6 unidades" sin tamaño por unidad no es multipaquete (decisión 17).
function extraerTamanoYMultiplo(texto) {
  let resto = texto;
  let multiplo = 1;
  let tamano = { tamanoValor: null, tamanoUnidad: null };

  const conTamano = MULTIPAQUETE_CON_TAMANO.exec(resto);
  if (conTamano) {
    multiplo = Number.parseInt(conTamano[1], 10);
    tamano = aTamano(conTamano[2], conTamano[3]);
    resto = `${resto.slice(0, conTamano.index)} ${resto.slice(conTamano.index + conTamano[0].length)}`;
    return { resto, multiplo, ...tamano };
  }
  for (const patron of [MULTIPAQUETE_PACK, MULTIPAQUETE_X]) {
    const coincide = patron.exec(resto);
    if (coincide) {
      multiplo = Number.parseInt(coincide[1], 10);
      resto = `${resto.slice(0, coincide.index)} ${resto.slice(coincide.index + coincide[0].length)}`;
      break;
    }
  }
  const suelto = TAMANO_SUELTO.exec(resto);
  if (suelto) {
    tamano = aTamano(suelto[1], suelto[2]);
    resto = `${resto.slice(0, suelto.index)} ${resto.slice(suelto.index + suelto[0].length)}`;
  }
  return { resto, multiplo, ...tamano };
}

// Quita todas las apariciones de `frase` por palabras completas. Texto y frase ya normalizados.
function quitarFrase(texto, frase) {
  const patron = new RegExp(`(?<= )${frase}(?= )`, 'g');
  const relleno = ` ${texto} `;
  if (!patron.test(relleno)) {
    return { texto, encontrada: false };
  }
  return { texto: limpiar(relleno.replace(patron, ' ')), encontrada: true };
}

function contieneFrase(texto, frase) {
  return ` ${texto} `.includes(` ${frase} `);
}

/**
 * Prepara los diccionarios de configuración (ya validados) para analizar nombres:
 * marcas: lista de textos; terminosGenericos: lista de textos;
 * variantes: { dimension: [[canonico, ...sinonimos], ...] }.
 */
function crearAnalizador({ marcas = [], terminosGenericos = [], variantes = {} } = {}) {
  const marcasNormalizadas = [...new Set(marcas.map(limpiar).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  const genericos = [...new Set(terminosGenericos.map(limpiar).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  const sinonimos = [];
  for (const [dimension, valores] of Object.entries(variantes)) {
    for (const [canonico, ...otros] of valores) {
      const nombreCanonico = limpiar(canonico);
      for (const sinonimo of [canonico, ...otros]) {
        const frase = limpiar(sinonimo);
        if (frase) {
          sinonimos.push({ frase, clave: `${limpiar(dimension)}=${nombreCanonico}` });
        }
      }
    }
  }
  sinonimos.sort((a, b) => b.frase.length - a.frase.length);

  /**
   * @param {{ nombreOriginal: string, marca: string|null }} producto
   * @returns claves duras, clave de variantes y resto del nombre (algoritmo del contrato, pasos 1-4)
   */
  function analizar({ nombreOriginal, marca }) {
    const nombreNormalizado = limpiar(nombreOriginal);
    const {
      resto: sinTamano,
      multiplo,
      tamanoValor,
      tamanoUnidad,
    } = extraerTamanoYMultiplo(sinTildes(nombreOriginal));
    let resto = limpiar(sinTamano);

    // Paso 2: la marca de la web gana (decisión 18); si no hay, la más larga de la lista que
    // aparezca en el nombre por palabras completas.
    let marcaNormalizada = limpiar(marca ?? '') || null;
    if (marcaNormalizada === null) {
      marcaNormalizada =
        marcasNormalizadas.find((m) => contieneFrase(nombreNormalizado, m)) ?? null;
    }
    if (marcaNormalizada !== null) {
      resto = quitarFrase(resto, marcaNormalizada).texto;
    }

    // Paso 3: variantes (sinónimos de mayor a menor longitud para que "sin azucar" gane a "azucar").
    const encontradas = new Set();
    for (const { frase, clave } of sinonimos) {
      const quitada = quitarFrase(resto, frase);
      if (quitada.encontrada) {
        encontradas.add(clave);
        resto = quitada.texto;
      }
    }
    const clavesVariantes = [...encontradas].sort().join('|');

    // Paso 4: términos genéricos.
    for (const termino of genericos) {
      resto = quitarFrase(resto, termino).texto;
    }

    return {
      nombreNormalizado,
      marcaNormalizada,
      tamanoValor,
      tamanoUnidad,
      multiplo,
      variantes: clavesVariantes,
      restoNormalizado: resto,
    };
  }

  return { analizar };
}

module.exports = { crearAnalizador, limpiar };
