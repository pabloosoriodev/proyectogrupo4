-- Crea los usuarios de PostgreSQL y sus permisos en el RDS de AWS (DEPLOY-02, SEC-06, ADR-0003).
-- Es el equivalente de db/setup-local.sql para AWS: ese archivo es solo para el PostgreSQL local.
-- Las contraseñas no viven en este archivo: entran como variables de psql. Ejecutar como el usuario
-- maestro del RDS (`comparador_admin`), con SSL y con las contraseñas ya guardadas en Parameter Store
-- (/comparador/<entorno>/db/api, /comparador/<entorno>/db/scraper):
--
--   psql "host=<DbEndpoint> port=5432 dbname=postgres user=comparador_admin sslmode=require" \
--     -v api_password=<...> -v scraper_password=<...> -v migraciones_password=<...> \
--     -f db/setup-aws.sql
--
-- Por defecto prepara `comparador_dev`; para otra base añade `-v db_name=comparador_test`.
-- La base debe existir: la crea RDS con `DBName` (y `comparador_test` la crea el humano a mano). Este
-- script NO crea bases.
--
-- Usuarios (ninguno es superusuario ni puede crear bases ni roles):
--   comparador_migraciones  dueño de la base, del esquema public y de las tablas; lo usa db:migrate.
--   comparador_api          solo SELECT.
--   comparador_scraper      SELECT, INSERT y UPDATE (no DELETE).
-- La API y el scraper no pueden crear ni cambiar tablas. No se crea `comparador_app` (solo local).
--
-- Es idempotente: si los usuarios ya existen, solo actualiza contraseñas y permisos. Vuelve a
-- ejecutarlo después de la primera migración: así `pgmigrations`, que se crea en ese momento, queda
-- sin acceso para la API y el scraper. Solo hay GRANT/REVOKE y cambios de dueño: no toma bloqueos
-- largos sobre tablas (CLAUDE.md §9); `lock_timeout` hace fallar en vez de esperar.
--
-- Nota: PostgreSQL puede registrar las contraseñas en sus logs si `log_statement` es `all`/`ddl`.
-- Los parámetros de RDS del proyecto no lo activan.

\set ON_ERROR_STOP on

\if :{?api_password}
\else
  \echo 'Falta la contrasena: ejecuta psql con -v api_password=<valor>'
  \quit
\endif
\if :{?scraper_password}
\else
  \echo 'Falta la contrasena: ejecuta psql con -v scraper_password=<valor>'
  \quit
\endif
\if :{?migraciones_password}
\else
  \echo 'Falta la contrasena: ejecuta psql con -v migraciones_password=<valor>'
  \quit
\endif
\if :{?db_name}
\else
  \set db_name comparador_dev
\endif

-- La base tiene que existir (A6): este script no la crea.
SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db_name') AS db_existe \gset
\if :db_existe
\else
  SELECT format('DO $e$ BEGIN RAISE EXCEPTION %L; END $e$',
                'La base ' || :'db_name' || ' no existe: crea la base antes de ejecutar este script')
  \gexec
\endif

SET lock_timeout = '10s';

-- Usuarios (son del servidor, no de una base). Se crean sin SUPERUSER, CREATEDB ni CREATEROLE (B8): son
-- los valores por defecto, y un maestro que no es superusuario no puede nombrarlos en ALTER ROLE.
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L',
              'comparador_migraciones', :'migraciones_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'comparador_migraciones')
\gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L',
              'comparador_migraciones', :'migraciones_password')
\gexec

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L',
              'comparador_api', :'api_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'comparador_api')
\gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L',
              'comparador_api', :'api_password')
\gexec

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L',
              'comparador_scraper', :'scraper_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'comparador_scraper')
\gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L',
              'comparador_scraper', :'scraper_password')
\gexec

-- Traspaso de la base (decisión 2). El maestro necesita poder asumir el rol dueño para cambiar el
-- dueño de la base y para dar permisos en nombre de comparador_migraciones (ALTER DEFAULT PRIVILEGES).
GRANT comparador_migraciones TO CURRENT_USER;

SELECT format('ALTER DATABASE %I OWNER TO %I', :'db_name', 'comparador_migraciones')
WHERE EXISTS (
  SELECT 1 FROM pg_database d
  WHERE d.datname = :'db_name'
    AND d.datdba <> (SELECT oid FROM pg_roles WHERE rolname = 'comparador_migraciones')
)
\gexec

-- Permisos dentro de la base elegida.
\connect :db_name
SET lock_timeout = '10s';

-- El esquema public pasa a comparador_migraciones (en PostgreSQL 15 o superior, si el esquema es de
-- `pg_database_owner` ya lo es a través de la base) y nadie más crea objetos en él (B3).
SELECT format('ALTER SCHEMA public OWNER TO %I', 'comparador_migraciones')
WHERE EXISTS (
  SELECT 1
  FROM pg_namespace n, pg_database d, pg_roles m
  WHERE n.nspname = 'public'
    AND d.datname = current_database()
    AND m.rolname = 'comparador_migraciones'
    AND n.nspowner <> m.oid
    AND NOT (n.nspowner = 'pg_database_owner'::regrole AND d.datdba = m.oid)
)
\gexec

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM comparador_api, comparador_scraper;
GRANT USAGE ON SCHEMA public TO comparador_api, comparador_scraper;

-- Se parte de cero para que volver a ejecutar el script también quite permisos de más (B6).
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM comparador_api, comparador_scraper;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO comparador_api;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO comparador_scraper;

-- Tablas que cree comparador_migraciones en el futuro (B4, B9).
ALTER DEFAULT PRIVILEGES FOR ROLE comparador_migraciones IN SCHEMA public
  REVOKE ALL ON TABLES FROM comparador_api, comparador_scraper;
ALTER DEFAULT PRIVILEGES FOR ROLE comparador_migraciones IN SCHEMA public
  GRANT SELECT ON TABLES TO comparador_api;
ALTER DEFAULT PRIVILEGES FOR ROLE comparador_migraciones IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO comparador_scraper;

-- El historial de migraciones solo lo toca comparador_migraciones (B5).
SELECT format('REVOKE ALL ON TABLE %I FROM comparador_api, comparador_scraper', 'pgmigrations')
WHERE to_regclass('public.pgmigrations') IS NOT NULL
\gexec
