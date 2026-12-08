// HU-03: datos de la búsqueda (contrato HU-03, sección I). Crea `categoria`, agrega
// `producto_grupo.categoria_id` (clave foránea) y `producto_grupo.marca_display`, completa los
// grupos que ya existen (I7) y crea el índice de trigramas de la búsqueda por nombre (I4).
// Regla del proyecto (CLAUDE.md §9): no bloqueante. La tabla es nueva; las columnas son nulas y sin
// valor por defecto (solo cambia el catálogo); la clave foránea se crea NOT VALID y se valida aparte;
// el índice usa CONCURRENTLY, que no puede ir dentro de una transacción: por eso noTransaction() y cada
// sentencia es idempotente, de modo que se puede reintentar si se corta a mitad.
// `unaccent` puede requerir un usuario con más permisos que comparador_app; `pg_trgm` ya existe (HU-02).

exports.up = (pgm) => {
  pgm.noTransaction();

  pgm.sql('CREATE EXTENSION IF NOT EXISTS unaccent');

  // unaccent() no es IMMUTABLE y un índice solo admite expresiones inmutables: se envuelve con el
  // diccionario fijado. normalizar_texto() es la misma normalización que usa la API en Node
  // (minúsculas, sin tildes, signos como espacios, espacios simples y recortados).
  pgm.sql(`
    CREATE OR REPLACE FUNCTION normalizar_texto(texto text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
      SELECT btrim(regexp_replace(lower(public.unaccent('public.unaccent'::regdictionary, texto)),
                                  '[^a-z0-9]+', ' ', 'g'))
    $$
  `);

  pgm.sql(`
    CREATE TABLE IF NOT EXISTS categoria (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      nombre text NOT NULL,
      nombre_normalizado text NOT NULL
    )
  `);
  pgm.sql(
    'CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS categoria_nombre_normalizado_key ' +
      'ON categoria (nombre_normalizado)',
  );

  pgm.sql('ALTER TABLE producto_grupo ADD COLUMN IF NOT EXISTS categoria_id bigint NULL');
  pgm.sql('ALTER TABLE producto_grupo ADD COLUMN IF NOT EXISTS marca_display text NULL');

  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'producto_grupo_categoria_id_fkey' AND conrelid = 'producto_grupo'::regclass
      ) THEN
        ALTER TABLE producto_grupo
          ADD CONSTRAINT producto_grupo_categoria_id_fkey
          FOREIGN KEY (categoria_id) REFERENCES categoria (id) NOT VALID;
      END IF;
    END
    $$
  `);

  // I7: los grupos de HU-02 se completan con los datos de su publicación más antigua. La categoría
  // es el primer nivel de categoria_origen ("/Lácteos/Leches/" -> "Lácteos", decisión 12).
  pgm.sql(`
    INSERT INTO categoria (nombre, nombre_normalizado)
    SELECT DISTINCT ON (normalizar_texto(primer_nivel)) primer_nivel, normalizar_texto(primer_nivel)
    FROM (
      SELECT DISTINCT ON (p.grupo_id)
        btrim(split_part(btrim(p.categoria_origen, '/'), '/', 1)) AS primer_nivel
      FROM publicacion p
      JOIN producto_grupo g ON g.id = p.grupo_id
      WHERE g.categoria_id IS NULL AND p.categoria_origen IS NOT NULL
      ORDER BY p.grupo_id, p.id
    ) primeras
    WHERE normalizar_texto(primer_nivel) <> ''
    ORDER BY normalizar_texto(primer_nivel), primer_nivel
    ON CONFLICT (nombre_normalizado) DO NOTHING
  `);
  pgm.sql(`
    UPDATE producto_grupo g
    SET categoria_id = c.id
    FROM (
      SELECT DISTINCT ON (p.grupo_id)
        p.grupo_id,
        normalizar_texto(split_part(btrim(p.categoria_origen, '/'), '/', 1)) AS normalizado
      FROM publicacion p
      WHERE p.categoria_origen IS NOT NULL
      ORDER BY p.grupo_id, p.id
    ) primeras
    JOIN categoria c ON c.nombre_normalizado = primeras.normalizado
    WHERE g.id = primeras.grupo_id AND g.categoria_id IS NULL
  `);
  pgm.sql(`
    UPDATE producto_grupo g
    SET marca_display = primeras.marca
    FROM (
      SELECT DISTINCT ON (p.grupo_id) p.grupo_id, btrim(p.marca) AS marca
      FROM publicacion p
      ORDER BY p.grupo_id, p.id
    ) primeras
    WHERE g.id = primeras.grupo_id AND g.marca_display IS NULL AND primeras.marca <> ''
  `);

  pgm.sql('ALTER TABLE producto_grupo VALIDATE CONSTRAINT producto_grupo_categoria_id_fkey');

  // I4: la búsqueda por nombre (LIKE '%término%' y similitud) usa este índice.
  pgm.sql(
    'CREATE INDEX CONCURRENTLY IF NOT EXISTS producto_grupo_nombre_trgm_idx ' +
      'ON producto_grupo USING gin (normalizar_texto(nombre_display) gin_trgm_ops)',
  );
};

// Quita lo que agregó `up`; no borra `comercio`, `publicacion` ni `producto_grupo`. Las extensiones
// no se eliminan: pueden haberlas creado otros usuarios.
exports.down = (pgm) => {
  pgm.noTransaction();
  pgm.sql('DROP INDEX IF EXISTS producto_grupo_nombre_trgm_idx');
  pgm.sql('ALTER TABLE producto_grupo DROP CONSTRAINT IF EXISTS producto_grupo_categoria_id_fkey');
  pgm.sql('ALTER TABLE producto_grupo DROP COLUMN IF EXISTS categoria_id');
  pgm.sql('ALTER TABLE producto_grupo DROP COLUMN IF EXISTS marca_display');
  pgm.sql('DROP TABLE IF EXISTS categoria');
  pgm.sql('DROP FUNCTION IF EXISTS normalizar_texto(text)');
};
