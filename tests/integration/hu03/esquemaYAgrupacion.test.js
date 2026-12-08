'use strict';

/**
 * Contrato HU-03 v3, comportamiento I (datos que esta HU agrega a la base y al guardado):
 * I1–I4 por consulta al catálogo de `comparador_test`; I5 e I6 con `npm run scrape:local` y webs
 * falsas. I7 (grupos existentes) e I9 (no bloqueante) van por revisión; I8 es la corrida completa
 * de las pruebas de HU-02: ver `informes/TESTER-HU-03.md`.
 */

const { conBase, columnasDe } = require('../../helpers/baseHu01');
const { exigirBaseHu03, limpiarHu03 } = require('../../helpers/baseHu03');
const { prod, catalogoDe, contextoDeSuite, ejecutarBien } = require('../../helpers/escenarioHu02');

jest.setTimeout(180000);

const consulta = (sql, valores = []) =>
  conBase(async (cliente) => (await cliente.query(sql, valores)).rows);

describe('[HU-03 I] esquema', () => {
  beforeAll(exigirBaseHu03);

  test('[I1] la tabla categoria tiene id, nombre y nombre_normalizado, y este último es único', async () => {
    const columnas = (await columnasDe('categoria')).map(({ nombre }) => nombre);
    const unicos = await consulta(
      `SELECT a.attname AS columna
         FROM pg_index i
         JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = 'categoria'::regclass AND i.indisunique`,
    );

    expect(columnas).toEqual(expect.arrayContaining(['id', 'nombre', 'nombre_normalizado']));
    expect(unicos.map(({ columna }) => columna)).toContain('nombre_normalizado');
  });

  test('[I2] producto_grupo.categoria_id: nula, con clave foránea validada a categoria (id); marca_display: texto nulo', async () => {
    const columnas = Object.fromEntries(
      (await columnasDe('producto_grupo')).map((columna) => [columna.nombre, columna]),
    );
    const claves = await consulta(
      `SELECT pg_get_constraintdef(c.oid) AS definicion, c.convalidated AS validada
         FROM pg_constraint c WHERE c.contype = 'f' AND c.conrelid = 'producto_grupo'::regclass`,
    );

    expect(columnas.categoria_id.nulo).toBe(true);
    expect(columnas.marca_display).toMatchObject({ tipo: 'text', nulo: true });
    const aCategoria = claves.filter(
      ({ definicion }) =>
        definicion.includes('(categoria_id)') && definicion.includes('REFERENCES categoria(id)'),
    );
    expect(aCategoria).toHaveLength(1);
    expect(aCategoria[0].validada).toBe(true);
  });

  test('[I3] la extensión unaccent está creada', async () => {
    const filas = await consulta("SELECT 1 FROM pg_extension WHERE extname = 'unaccent'");

    expect(filas).toHaveLength(1);
  });

  test('[I4] hay un índice GIN de trigramas para la búsqueda, además del de resto_normalizado de HU-02', async () => {
    const definiciones = (
      await consulta(
        `SELECT indexdef FROM pg_indexes
          WHERE schemaname = current_schema() AND tablename IN ('producto_grupo', 'categoria')`,
      )
    ).map(({ indexdef }) => indexdef);

    const deBusqueda = definiciones.filter(
      (definicion) =>
        /USING gin/i.test(definicion) &&
        definicion.includes('gin_trgm_ops') &&
        !/\(resto_normalizado/.test(definicion),
    );
    expect(deBusqueda.length).toBeGreaterThan(0);
  });
});

describe('[HU-03 I] categoría y marca al agrupar', () => {
  const ctx = contextoDeSuite();

  beforeAll(exigirBaseHu03);
  beforeEach(limpiarHu03);
  afterEach(ctx.cerrarTodo);
  afterAll(limpiarHu03);

  const grupoDe = async (nombre) =>
    (
      await consulta(
        `SELECT g.id, g.marca_display, c.nombre AS categoria, c.nombre_normalizado AS categoria_normalizada
           FROM producto_grupo g
           JOIN publicacion p ON p.grupo_id = g.id
           LEFT JOIN categoria c ON c.id = g.categoria_id
          WHERE p.nombre_original = $1`,
        [nombre],
      )
    )[0];

  const ejecutarCon = async (...productos) => {
    const escenario = await ctx.preparar({
      comercios: [{ clave: 'wong', catalogo: catalogoDe(...productos) }],
    });
    await ejecutarBien(escenario);
  };

  test('[I5, I6] al crear un grupo: la categoría es el primer nivel de categoria_origen y marca_display la marca de la publicación', async () => {
    await ejecutarCon(
      prod('Leche Gloria Evaporada 400 g', 'Gloria', {
        categoria: '/Lácteos/Leches/Leche Evaporada/',
      }),
    );

    const grupo = await grupoDe('Leche Gloria Evaporada 400 g');

    expect(grupo).toMatchObject({
      categoria: 'Lácteos',
      categoria_normalizada: 'lacteos',
      marca_display: 'Gloria',
    });
  });

  test('[I5] si la categoría ya existe no se duplica', async () => {
    await ejecutarCon(
      prod('Leche Gloria Evaporada 400 g', 'Gloria', { categoria: '/Lácteos/Leches/' }),
      prod('Yogurt Laive Fresa 1 L', 'Laive', { categoria: '/Lácteos/Yogures/' }),
    );

    const filas = await consulta(
      "SELECT nombre FROM categoria WHERE nombre_normalizado = 'lacteos'",
    );

    expect(filas).toHaveLength(1);
  });

  test('[I6] sin marca en la publicación, marca_display es nulo', async () => {
    await ejecutarCon(prod('Arroz Costeño 1 kg', '', { categoria: '/Abarrotes/Arroz/' }));

    const grupo = await grupoDe('Arroz Costeño 1 kg');

    expect(grupo.marca_display).toBeNull();
  });

  test('[I5] sin categoria_origen, categoria_id es nulo', async () => {
    const producto = prod('Sal Marina 1 kg', 'Emsal');
    producto.categories = [];
    await ejecutarCon(producto);

    const grupo = await grupoDe('Sal Marina 1 kg');

    expect(grupo).toBeDefined();
    expect(grupo.categoria).toBeNull();
  });
});
