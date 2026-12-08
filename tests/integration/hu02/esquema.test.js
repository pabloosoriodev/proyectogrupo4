'use strict';

/**
 * Contrato HU-02, comportamiento I (base de datos): lo que se puede ver en el esquema de
 * `comparador_test` una vez aplicada la migración. Lo que solo se ve leyendo la migración o la
 * plantilla (I6, I8, `CONCURRENTLY`, `NOT VALID`) va por revisión: ver `informes/TESTER-HU-02.md`.
 */

const { conBase, columnasDe } = require('../../helpers/baseHu01');
const { exigirBaseHu02 } = require('../../helpers/escenarioHu02');
const { columnasDeGrupo } = require('../../helpers/baseHu02');
const { TABLA_PUBLICACION } = require('../../fixtures/hu01/contratoHu01');
const { TABLA_GRUPO, EXTENSION_TRIGRAMAS } = require('../../fixtures/hu02/contratoHu02');

describe('[HU-02 I] esquema de la base de pruebas', () => {
  beforeAll(exigirBaseHu02);

  test('[I1] producto_grupo tiene las columnas del contrato y no tiene categoria_id', async () => {
    const columnas = await columnasDeGrupo();

    expect(columnas).toEqual(
      expect.arrayContaining([
        'id',
        'nombre_display',
        'marca_normalizada',
        'tamano_valor',
        'tamano_unidad',
        'multiplo',
        'variantes',
        'resto_normalizado',
      ]),
    );
    expect(columnas).not.toContain('categoria_id');
  });

  test('[I1] no existe la tabla categoria (decisión 14)', async () => {
    const existe = await conBase(async (cliente) => {
      const { rows } = await cliente.query(
        `SELECT 1 FROM information_schema.tables
          WHERE table_schema = current_schema() AND table_name = 'categoria'`,
      );
      return rows.length > 0;
    });

    expect(existe).toBe(false);
  });

  test('[I1] marca_normalizada, tamano_valor y tamano_unidad admiten nulos', async () => {
    const columnas = Object.fromEntries(
      (await columnasDe(TABLA_GRUPO)).map(({ nombre, nulo }) => [nombre, nulo]),
    );

    expect(columnas).toMatchObject({
      marca_normalizada: true,
      tamano_valor: true,
      tamano_unidad: true,
    });
  });

  test('[I2] publicacion tiene la columna nombre_normalizado', async () => {
    const nombres = (await columnasDe(TABLA_PUBLICACION)).map(({ nombre }) => nombre);

    expect(nombres).toContain('nombre_normalizado');
  });

  test('[I3] publicacion.grupo_id referencia producto_grupo (id)', async () => {
    const referencias = await conBase(async (cliente) => {
      const { rows } = await cliente.query(
        `SELECT pg_get_constraintdef(c.oid) AS definicion
           FROM pg_constraint c
          WHERE c.contype = 'f' AND c.conrelid = $1::regclass`,
        [TABLA_PUBLICACION],
      );
      return rows.map(({ definicion }) => definicion);
    });

    expect(
      referencias.some(
        (definicion) =>
          definicion.includes('(grupo_id)') && definicion.includes(`REFERENCES ${TABLA_GRUPO}(id)`),
      ),
    ).toBe(true);
  });

  test('[I4] índice sobre las cinco columnas de candidatos e índice GIN de trigramas sobre resto_normalizado', async () => {
    const definiciones = await conBase(async (cliente) => {
      const { rows } = await cliente.query(
        'SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND tablename = $1',
        [TABLA_GRUPO],
      );
      return rows.map(({ indexdef }) => indexdef);
    });

    const columnasClave = [
      'marca_normalizada',
      'tamano_valor',
      'tamano_unidad',
      'multiplo',
      'variantes',
    ];
    expect(
      definiciones.some((definicion) => columnasClave.every((c) => definicion.includes(c))),
    ).toBe(true);
    expect(
      definiciones.some(
        (definicion) =>
          /USING gin/i.test(definicion) &&
          definicion.includes('resto_normalizado') &&
          definicion.includes('gin_trgm_ops'),
      ),
    ).toBe(true);
  });

  test('[I5] la extensión pg_trgm está creada', async () => {
    const hay = await conBase(async (cliente) => {
      const { rows } = await cliente.query('SELECT 1 FROM pg_extension WHERE extname = $1', [
        EXTENSION_TRIGRAMAS,
      ]);
      return rows.length > 0;
    });

    expect(hay).toBe(true);
  });
});
