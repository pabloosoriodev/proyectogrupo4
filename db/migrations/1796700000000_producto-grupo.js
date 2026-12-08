// HU-02: agrupación de productos (contrato HU-02, sección I). Crea `producto_grupo`, agrega
// `publicacion.nombre_normalizado`, la clave foránea `publicacion.grupo_id -> producto_grupo` y los
// índices de la agrupación (ADR-0005).
// Regla del proyecto (CLAUDE.md §9): no bloqueante. La tabla es nueva; la columna es nula y sin
// valor por defecto (solo cambia el catálogo); la clave foránea se crea NOT VALID (bloqueo breve) y
// se valida aparte (no bloquea lecturas ni escrituras); los índices usan CONCURRENTLY, que no puede
// ir dentro de una transacción: por eso noTransaction() y cada sentencia es idempotente, de modo que
// se puede reintentar si se corta a mitad.
// CREATE EXTENSION pg_trgm puede requerir un usuario con más permisos que comparador_app: si falla,
// lo aplica el humano con otro usuario y la migración se reintenta.

exports.up = (pgm) => {
  pgm.noTransaction();

  pgm.sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');

  // Sin categoria_id: llega con HU-03 (decisión 14).
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS producto_grupo (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      nombre_display text NOT NULL,
      marca_normalizada text NULL,
      tamano_valor numeric NULL,
      tamano_unidad text NULL CHECK (tamano_unidad IN ('ml', 'g', 'u')),
      multiplo integer NOT NULL DEFAULT 1 CHECK (multiplo >= 1),
      variantes text NOT NULL DEFAULT '',
      resto_normalizado text NOT NULL DEFAULT '',
      CHECK ((tamano_valor IS NULL) = (tamano_unidad IS NULL))
    )
  `);

  pgm.sql('ALTER TABLE publicacion ADD COLUMN IF NOT EXISTS nombre_normalizado text NULL');

  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'publicacion_grupo_id_fkey' AND conrelid = 'publicacion'::regclass
      ) THEN
        ALTER TABLE publicacion
          ADD CONSTRAINT publicacion_grupo_id_fkey
          FOREIGN KEY (grupo_id) REFERENCES producto_grupo (id) NOT VALID;
      END IF;
    END
    $$
  `);
  pgm.sql('ALTER TABLE publicacion VALIDATE CONSTRAINT publicacion_grupo_id_fkey');

  pgm.sql(
    'CREATE INDEX CONCURRENTLY IF NOT EXISTS producto_grupo_claves_idx ' +
      'ON producto_grupo (marca_normalizada, tamano_valor, tamano_unidad, multiplo, variantes)',
  );
  pgm.sql(
    'CREATE INDEX CONCURRENTLY IF NOT EXISTS producto_grupo_resto_trgm_idx ' +
      'ON producto_grupo USING gin (resto_normalizado gin_trgm_ops)',
  );
};

// Deja las tablas de HU-01 como estaban: las publicaciones vuelven a grupo_id nulo y no se borra
// `comercio` ni `publicacion`. La extensión pg_trgm no se elimina: puede haberla creado otro
// usuario y otros objetos (HU-03) pueden usarla.
exports.down = (pgm) => {
  pgm.noTransaction();
  pgm.sql('ALTER TABLE publicacion DROP CONSTRAINT IF EXISTS publicacion_grupo_id_fkey');
  pgm.sql('UPDATE publicacion SET grupo_id = NULL WHERE grupo_id IS NOT NULL');
  pgm.sql('ALTER TABLE publicacion DROP COLUMN IF EXISTS nombre_normalizado');
  pgm.sql('DROP TABLE IF EXISTS producto_grupo');
};
