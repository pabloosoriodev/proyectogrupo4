// HU-04: índice sobre publicacion (grupo_id) (contrato HU-04, sección F). La clave foránea de HU-02
// no tiene índice y la consulta de precios por producto filtra por esa columna.
// Regla del proyecto (CLAUDE.md §9): no bloqueante. CONCURRENTLY no toma bloqueo que impida leer ni
// escribir, pero no puede ir dentro de una transacción: por eso noTransaction(); IF NOT EXISTS la
// hace idempotente (se puede reintentar si se corta).

exports.up = (pgm) => {
  pgm.noTransaction();
  pgm.sql(
    'CREATE INDEX CONCURRENTLY IF NOT EXISTS publicacion_grupo_id_idx ON publicacion (grupo_id)',
  );
};

// Quita solo el índice.
exports.down = (pgm) => {
  pgm.noTransaction();
  pgm.sql('DROP INDEX CONCURRENTLY IF EXISTS publicacion_grupo_id_idx');
};
