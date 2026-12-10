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
  String.raw`(?:\b(?:pack|paquete)\s*)?(?<![\d.,])(\d+)\s*x\s*${TAMANO}`,
);
const MULTIPAQUETE_PACK = /\bpack\s*(\d+)(?![\d.,]*\d)/;
const MULTIPAQUETE_X = new RegExp(
  String.raw`(?<![a-z\d])x\s*(\d+)(?!\d|[.,]\d|\s*(?:${UNIDAD})(?![a-z]))`,
);
const TAMANO_SUELTO = new RegExp(String.raw`(?<![\d.,])${TAMANO}`);

// Decisión 29 (v5): multipaquete escrito con una palabra. Cuenta siempre, haya o no tamaño por
// unidad (aclaración del LEAD). Son reglas de reconocimiento fijadas por el contrato, como las
// unidades de la sección N, no diccionarios de configuración.
const MULTIPAQUETE_PALABRAS = new Map([
  ['twopack', 2],
  ['tripack', 3],
  ['fourpack', 4],
  ['sixpack', 6],
]);
const MULTIPAQUETE_PALABRA = new RegExp(
  String.raw`\b(${[...MULTIPAQUETE_PALABRAS.keys()].join('|')})\b`,
);
// Decisión 29: `paquete N` solo cuenta junto a un tamaño por unidad (se aplica si hay tamaño).
const MULTIPAQUETE_PAQUETE = new RegExp(
  String.raw`\bpaquete\s*(\d+)(?![\d.,]*\d)(?!\s*(?:${UNIDAD})(?![a-z]))`,
);

// Decisión 30 (v5): la dimensión de envase, nombrada por el contrato (sección D). Sus valores
// (lata, botella...) siguen llegando solo por configuración.
const DIMENSION_ENVASE = 'presentacion';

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

  const quitar = (coincide) =>
    `${resto.slice(0, coincide.index)} ${resto.slice(coincide.index + coincide[0].length)}`;

  const conTamano = MULTIPAQUETE_CON_TAMANO.exec(resto);
  if (conTamano) {
    multiplo = Number.parseInt(conTamano[1], 10);
    tamano = aTamano(conTamano[2], conTamano[3]);
    resto = quitar(conTamano);
    return { resto, multiplo, ...tamano };
  }
  let encontrado = false;
  for (const patron of [MULTIPAQUETE_PACK, MULTIPAQUETE_X]) {
    const coincide = patron.exec(resto);
    if (coincide) {
      multiplo = Number.parseInt(coincide[1], 10);
      resto = quitar(coincide);
      encontrado = true;
      break;
    }
  }
  if (!encontrado) {
    const palabra = MULTIPAQUETE_PALABRA.exec(resto);
    if (palabra) {
      multiplo = MULTIPAQUETE_PALABRAS.get(palabra[1]);
      resto = quitar(palabra);
      encontrado = true;
    }
  }
  const suelto = TAMANO_SUELTO.exec(resto);
  if (suelto) {
    tamano = aTamano(suelto[1], suelto[2]);
    resto = quitar(suelto);
    if (!encontrado) {
      const paquete = MULTIPAQUETE_PAQUETE.exec(resto);
      if (paquete) {
        multiplo = Number.parseInt(paquete[1], 10);
        resto = quitar(paquete);
      }
    }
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

// "azucar=zero|presentacion=lata" -> Map { azucar => zero, presentacion => lata }.
function aMapaVariantes(clave) {
  return new Map(
    clave
      .split('|')
      .filter(Boolean)
      .map((par) => par.split('=')),
  );
}

/**
 * Paso 5 con la decisión 30 (v5): las variantes deben ser iguales, salvo el envase cuando solo uno
 * de los dos lo tiene. Dos envases distintos no son compatibles (caso V8).
 */
function variantesCompatibles(claveA, claveB) {
  if (claveA === claveB) {
    return true;
  }
  const a = aMapaVariantes(claveA);
  const b = aMapaVariantes(claveB);
  const envaseA = a.get(DIMENSION_ENVASE);
  const envaseB = b.get(DIMENSION_ENVASE);
  if (envaseA !== undefined && envaseB !== undefined && envaseA !== envaseB) {
    return false;
  }
  a.delete(DIMENSION_ENVASE);
  b.delete(DIMENSION_ENVASE);
  if (a.size !== b.size) {
    return false;
  }
  for (const [dimension, valor] of a) {
    if (b.get(dimension) !== valor) {
      return false;
    }
  }
  return true;
}

/**
 * Prepara los diccionarios de configuración (ya validados) para analizar nombres:
 * marcas: lista de textos; terminosGenericos: lista de textos;
 * variantes: { dimension: [[canonico, ...sinonimos], ...] }; palabrasVacias: lista de textos.
 */
function crearAnalizador({
  marcas = [],
  terminosGenericos = [],
  variantes = {},
  palabrasVacias = [],
} = {}) {
  // Decisión 31: cada entrada normalizada puede dar varias palabras ("de la" -> "de", "la").
  const vacias = new Set(palabrasVacias.flatMap((p) => limpiar(p).split(' ')).filter(Boolean));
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

  /**
   * Sección S (decisión 28): palabras del resto como conjunto (sin palabrasVacias) y números como
   * lista ordenada. Cada secuencia de dígitos es un número ("14cm" -> número 14 y palabra "cm").
   */
  function firma(restoNormalizado) {
    const numeros = restoNormalizado.match(/\d+/g) ?? [];
    const palabras = new Set(
      restoNormalizado
        .replace(/\d+/g, ' ')
        .split(' ')
        .filter((palabra) => palabra !== '' && !vacias.has(palabra)),
    );
    return `${[...palabras].sort().join(' ')}#${numeros.join(' ')}`;
  }

  return { analizar, firma };
}

module.exports = { crearAnalizador, limpiar, variantesCompatibles };
