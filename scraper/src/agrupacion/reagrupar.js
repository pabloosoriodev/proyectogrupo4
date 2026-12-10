// Reagrupación de lo que ya existe (contrato HU-02 v5, sección RG, decisión 32; aclaraciones 34-37
// de la v5.1). Rehace los grupos con la regla v5 sin bloquear tablas:
//   1. Lee las publicaciones (sin bloqueos) y simula en memoria la agrupación desde cero, en orden
//      comercio_id y luego publicacion.id ascendentes, con la misma decisión que el scraper
//      (elegirCandidato) y similarity() de pg_trgm calculada en la base.
//   2. A cada grupo simulado le asigna el grupo actual con el que comparte más publicaciones (para
//      que cambien pocos id); si no hay ninguno libre, se crea uno.
//   3. Aplica los cambios por comercio, cada uno en una transacción corta (RG6): crea o actualiza
//      los grupos cuya publicación creadora es de ese comercio y mueve sus publicaciones. Si algo
//      falla, la transacción del comercio se deshace y ninguna publicación queda sin grupo (RG7).
//   4. Borra los grupos sin publicaciones (RG3).
// Solo cambia publicacion.grupo_id (RG4). Una segunda ejecución no cambia nada (RG5).
const { elegirCandidato, tomarBloqueo, primerNivel, INSERT_GRUPO } = require('./agrupar');
const { limpiar, variantesCompatibles } = require('./normalizar');

const SELECT_PUBLICACIONES = `
  SELECT id, comercio_id, nombre_original, marca, categoria_origen, grupo_id
  FROM publicacion
  ORDER BY comercio_id, id
`;

// Similitud entre el resto del producto y los restos de los grupos simulados candidatos.
const SELECT_SIMILITUDES = `
  SELECT similarity(t.resto, $1::text) AS similitud,
         similarity(t.resto, $1::text) > $2::real AS supera
  FROM unnest($3::text[]) WITH ORDINALITY AS t(resto, orden)
  ORDER BY t.orden
`;

const SELECT_CATEGORIA = 'SELECT id FROM categoria WHERE nombre_normalizado = $1';
const INSERT_CATEGORIA = `
  INSERT INTO categoria (nombre, nombre_normalizado)
  VALUES ($1, $2)
  ON CONFLICT (nombre_normalizado) DO NOTHING
  RETURNING id
`;

// Deja un grupo reutilizado como quedaría desde cero; si ya está igual no escribe nada (RG5).
const UPDATE_GRUPO = `
  UPDATE producto_grupo
  SET nombre_display = $2, marca_normalizada = $3, tamano_valor = $4, tamano_unidad = $5,
      multiplo = $6, variantes = $7, resto_normalizado = $8, categoria_id = $9, marca_display = $10
  WHERE id = $1
    AND (nombre_display, marca_normalizada, tamano_valor, tamano_unidad, multiplo, variantes,
         resto_normalizado, categoria_id, marca_display)
      IS DISTINCT FROM
        ($2::text, $3::text, $4::numeric, $5::text, $6::integer, $7::text, $8::text, $9::bigint,
         $10::text)
`;

// Solo mueve la publicación si sigue en el grupo que se leyó (si otro proceso la cambió, se deja).
const UPDATE_PUBLICACIONES = `
  UPDATE publicacion AS p
  SET grupo_id = d.grupo_id
  FROM unnest($1::bigint[], $2::bigint[], $3::bigint[]) AS d(id, grupo_id, previo)
  WHERE p.id = d.id AND p.grupo_id IS NOT DISTINCT FROM d.previo
`;

const DELETE_GRUPOS_VACIOS = `
  DELETE FROM producto_grupo AS g
  WHERE NOT EXISTS (SELECT 1 FROM publicacion AS p WHERE p.grupo_id = g.id)
`;

const compararIds = (a, b) => {
  const x = BigInt(a);
  const y = BigInt(b);
  if (x === y) {
    return 0;
  }
  return x < y ? -1 : 1;
};

/** Paso 1: agrupación desde cero en memoria. Devuelve los grupos con creador y miembros. */
async function simular(pool, publicaciones, analizador, umbral) {
  const grupos = [];
  const porClave = new Map();
  for (const publicacion of publicaciones) {
    const analisis = analizador.analizar({
      nombreOriginal: publicacion.nombre_original,
      marca: publicacion.marca,
    });
    const clave = JSON.stringify([
      analisis.marcaNormalizada,
      analisis.tamanoValor,
      analisis.tamanoUnidad,
      analisis.multiplo,
    ]);
    const mismos = porClave.get(clave) ?? [];
    const vacio = analisis.restoNormalizado === '';
    // Mismos filtros que SELECT_CANDIDATOS de agrupar.js; los de JS se aplican antes de pedir la
    // similitud a la base solo para hacer menos consultas (elegirCandidato los vuelve a aplicar).
    let candidatos = [];
    if (vacio) {
      if (analisis.marcaNormalizada !== null) {
        candidatos = mismos
          .filter((g) => g.analisis.restoNormalizado === '')
          .map((g) => ({ ...aCandidato(g), similitud: 0 }));
      }
    } else {
      const firma = analizador.firma(analisis.restoNormalizado);
      const posibles = mismos.filter(
        (g) =>
          g.analisis.restoNormalizado !== '' &&
          variantesCompatibles(analisis.variantes, g.analisis.variantes) &&
          analizador.firma(g.analisis.restoNormalizado) === firma,
      );
      if (posibles.length > 0) {
        const { rows } = await pool.query(SELECT_SIMILITUDES, [
          analisis.restoNormalizado,
          umbral,
          posibles.map((g) => g.analisis.restoNormalizado),
        ]);
        candidatos = posibles
          .map((g, i) => ({
            ...aCandidato(g),
            similitud: rows[i].similitud,
            supera: rows[i].supera,
          }))
          .filter((c) => c.supera);
      }
    }
    const elegido = elegirCandidato(analisis, candidatos, analizador);
    let grupo;
    if (elegido === null) {
      grupo = { indice: grupos.length, creador: publicacion, analisis, miembros: [] };
      grupos.push(grupo);
      mismos.push(grupo);
      porClave.set(clave, mismos);
    } else {
      grupo = grupos[elegido];
    }
    grupo.miembros.push(publicacion);
  }
  return grupos;
}

function aCandidato(grupo) {
  return {
    id: grupo.indice,
    variantes: grupo.analisis.variantes,
    restoNormalizado: grupo.analisis.restoNormalizado,
  };
}

/**
 * Paso 2: a cada grupo simulado, el grupo actual con más publicaciones en común (de mayor a menor
 * coincidencia; en empate, el menor id actual y luego el grupo simulado creado antes).
 */
function asignarGruposActuales(grupos) {
  const pares = [];
  for (const grupo of grupos) {
    const comunes = new Map();
    for (const publicacion of grupo.miembros) {
      if (publicacion.grupo_id !== null) {
        comunes.set(publicacion.grupo_id, (comunes.get(publicacion.grupo_id) ?? 0) + 1);
      }
    }
    for (const [grupoActual, cantidad] of comunes) {
      pares.push({ grupo, grupoActual, cantidad });
    }
  }
  pares.sort(
    (a, b) =>
      b.cantidad - a.cantidad ||
      compararIds(a.grupoActual, b.grupoActual) ||
      a.grupo.indice - b.grupo.indice,
  );
  const usados = new Set();
  for (const grupo of grupos) {
    grupo.destino = null;
  }
  for (const { grupo, grupoActual } of pares) {
    if (grupo.destino === null && !usados.has(grupoActual)) {
      grupo.destino = grupoActual;
      usados.add(grupoActual);
    }
  }
}

// Categoría del grupo (HU-03, I5): la busca y solo la crea si falta, para no escribir de más.
async function categoriaId(cliente, cache, categoriaOrigen) {
  const nombre = primerNivel(categoriaOrigen);
  const normalizado = nombre === null ? '' : limpiar(nombre);
  if (normalizado === '') {
    return null;
  }
  if (!cache.has(normalizado)) {
    let { rows } = await cliente.query(SELECT_CATEGORIA, [normalizado]);
    if (rows.length === 0) {
      ({ rows } = await cliente.query(INSERT_CATEGORIA, [nombre, normalizado]));
    }
    if (rows.length === 0) {
      ({ rows } = await cliente.query(SELECT_CATEGORIA, [normalizado]));
    }
    cache.set(normalizado, rows[0].id);
  }
  return cache.get(normalizado);
}

function valoresGrupo(grupo, categoria) {
  const { creador, analisis } = grupo;
  return [
    creador.nombre_original,
    analisis.marcaNormalizada,
    analisis.tamanoValor,
    analisis.tamanoUnidad,
    analisis.multiplo,
    analisis.variantes,
    analisis.restoNormalizado,
    categoria,
    creador.marca?.trim() || null,
  ];
}

/**
 * Ejecuta `trabajo(cliente)` en una transacción corta con el bloqueo de aplicación de la
 * agrupación del scraper (no se pisan). Si la conexión se corta, el cliente emite 'error': se
 * escucha para que el fallo llegue como excepción (log error y código ≠ 0, RG7) en lugar de
 * terminar el proceso, y la conexión rota se descarta del pool.
 */
async function enTransaccion(pool, trabajo) {
  const cliente = await pool.connect();
  let conexionRota = null;
  const alFallar = (error) => {
    conexionRota = error;
  };
  cliente.on('error', alFallar);
  try {
    await cliente.query('BEGIN');
    await tomarBloqueo(cliente);
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    try {
      await cliente.query('ROLLBACK');
    } catch {
      // La conexión ya está rota; el error original es el que importa.
    }
    conexionRota ??= error;
    throw error;
  } finally {
    // Si hubo un fallo, la conexión se descarta y el listener se queda: un 'error' tardío de esa
    // conexión no debe terminar el proceso.
    if (conexionRota === null) {
      cliente.removeListener('error', alFallar);
    }
    cliente.release(conexionRota ?? undefined);
  }
}

/** Paso 3: los cambios de un comercio, en una transacción corta. */
async function aplicarComercio(pool, comercioId, grupos, porPublicacion) {
  const propios = grupos.filter((g) => g.creador.comercio_id === comercioId);
  const publicaciones = [...porPublicacion.values()].filter(
    (p) => p.publicacion.comercio_id === comercioId,
  );
  const creados = new Map();
  const movidas = await enTransaccion(pool, async (cliente) => {
    creados.clear();
    const cache = new Map();
    for (const grupo of propios) {
      const categoria = await categoriaId(cliente, cache, grupo.creador.categoria_origen);
      if (grupo.destino === null) {
        const { rows } = await cliente.query(INSERT_GRUPO, valoresGrupo(grupo, categoria));
        creados.set(grupo, rows[0].id);
      } else {
        await cliente.query(UPDATE_GRUPO, [grupo.destino, ...valoresGrupo(grupo, categoria)]);
      }
    }
    const ids = [];
    const destinos = [];
    const previos = [];
    for (const { publicacion, grupo } of publicaciones) {
      const destino = grupo.destino ?? creados.get(grupo);
      if (publicacion.grupo_id === null || compararIds(publicacion.grupo_id, destino) !== 0) {
        ids.push(publicacion.id);
        destinos.push(destino);
        previos.push(publicacion.grupo_id);
      }
    }
    if (ids.length === 0) {
      return 0;
    }
    const { rowCount } = await cliente.query(UPDATE_PUBLICACIONES, [ids, destinos, previos]);
    return rowCount;
  });
  // Solo después del COMMIT los grupos creados pasan a existir para los comercios siguientes.
  for (const [grupo, id] of creados) {
    grupo.destino = id;
  }
  return { gruposCreados: creados.size, publicacionesReagrupadas: movidas };
}

/** Paso 4: borra los grupos que quedaron sin publicaciones. */
async function borrarGruposVacios(pool) {
  return enTransaccion(pool, async (cliente) => {
    const { rowCount } = await cliente.query(DELETE_GRUPOS_VACIOS);
    return rowCount;
  });
}

/**
 * Reagrupa todas las publicaciones. Devuelve
 * { publicacionesReagrupadas, gruposCreados, gruposEliminados } (caso RG9).
 */
async function reagrupar({ pool, analizador, umbral }) {
  const { rows: publicaciones } = await pool.query(SELECT_PUBLICACIONES);
  const grupos = await simular(pool, publicaciones, analizador, umbral);
  asignarGruposActuales(grupos);

  const porPublicacion = new Map();
  for (const grupo of grupos) {
    for (const publicacion of grupo.miembros) {
      porPublicacion.set(publicacion.id, { publicacion, grupo });
    }
  }
  const comercios = [...new Set(publicaciones.map((p) => p.comercio_id))];

  let publicacionesReagrupadas = 0;
  let gruposCreados = 0;
  for (const comercioId of comercios) {
    const resumen = await aplicarComercio(pool, comercioId, grupos, porPublicacion);
    publicacionesReagrupadas += resumen.publicacionesReagrupadas;
    gruposCreados += resumen.gruposCreados;
  }
  const gruposEliminados = await borrarGruposVacios(pool);
  return { publicacionesReagrupadas, gruposCreados, gruposEliminados };
}

module.exports = { reagrupar };
