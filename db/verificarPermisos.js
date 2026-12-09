// Verificación de permisos (SEC-06, DEPLOY-02 C1-C2): comprueba con has_table_privilege que la API
// solo lee y que el scraper no borra, en todas las tablas de `public` salvo `pgmigrations`.
// Se usa con `npm run db:check -- --permisos`.

const API_ROLE = 'comparador_api';
const SCRAPER_ROLE = 'comparador_scraper';
const MIGRATIONS_TABLE = 'pgmigrations';

const ALL_TABLE_PRIVILEGES = [
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'TRUNCATE',
  'REFERENCES',
  'TRIGGER',
];

const EXPECTED_PRIVILEGES = {
  [API_ROLE]: ['SELECT'],
  [SCRAPER_ROLE]: ['SELECT', 'INSERT', 'UPDATE'],
};

// Devuelve la lista de desviaciones: { usuario, tabla, permiso, tipo: 'de mas' | 'faltante' }.
// `tabla` es null cuando la desviación es sobre el esquema (CREATE).
async function findPermissionDeviations(client) {
  const deviations = [];
  const roles = Object.keys(EXPECTED_PRIVILEGES);

  const { rows: existingRoles } = await client.query(
    'SELECT rolname FROM pg_roles WHERE rolname = ANY($1)',
    [roles],
  );
  const existing = new Set(existingRoles.map((row) => row.rolname));
  for (const role of roles) {
    if (!existing.has(role)) {
      deviations.push({ usuario: role, tabla: null, permiso: 'LOGIN', tipo: 'faltante' });
    }
  }
  const presentRoles = roles.filter((role) => existing.has(role));

  const { rows: tables } = await client.query(
    `SELECT c.oid AS oid, c.relname AS tabla
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relname <> $1
      ORDER BY c.relname`,
    [MIGRATIONS_TABLE],
  );

  for (const role of presentRoles) {
    for (const { oid, tabla } of tables) {
      for (const privilege of ALL_TABLE_PRIVILEGES) {
        const { rows } = await client.query(
          'SELECT has_table_privilege($1, $2::oid, $3) AS tiene',
          [role, oid, privilege],
        );
        const has = rows[0].tiene;
        const expected = EXPECTED_PRIVILEGES[role].includes(privilege);
        if (has && !expected) {
          deviations.push({ usuario: role, tabla, permiso: privilege, tipo: 'de mas' });
        } else if (!has && expected) {
          deviations.push({ usuario: role, tabla, permiso: privilege, tipo: 'faltante' });
        }
      }
    }

    // Nadie más que el dueño crea tablas en public (B3).
    const { rows } = await client.query(
      `SELECT has_schema_privilege($1, 'public', 'CREATE') AS crea`,
      [role],
    );
    if (rows[0].crea) {
      deviations.push({ usuario: role, tabla: null, permiso: 'CREATE', tipo: 'de mas' });
    }
  }

  return { deviations, tableCount: tables.length };
}

module.exports = { findPermissionDeviations, API_ROLE, SCRAPER_ROLE, MIGRATIONS_TABLE };
