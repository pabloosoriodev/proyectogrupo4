-- Usuarios y base de desarrollo LOCAL (aclaración 18 de SPRINT0.md; DEPLOY-01, sección A).
-- Solo para el PostgreSQL 16 local; no se ejecuta en AWS.
--
-- Usuarios:
--   comparador_app      dueño de la base y de las tablas; usuario de migraciones (db:migrate)
--   comparador_api      solo SELECT sobre comercio y publicacion (SEC-01, ADR-0003)
--   comparador_scraper  SELECT, INSERT y UPDATE sobre comercio y publicacion; sin DELETE
-- Ninguno de los dos últimos puede crear objetos en el esquema public (caso A3).
--
-- Las contraseñas no viven en este archivo: entran como variables de psql. Ejecutar como
-- `postgres`, conectado a la base que recibe los permisos (comparador_dev o comparador_test) y
-- DESPUÉS de `npm run db:migrate` sobre esa base (los permisos se dan sobre tablas que ya existen):
--
--   psql -U postgres -h localhost -p 5432 -d comparador_dev \
--     -v app_password=<DB_PASSWORD> -v api_password=<DB_API_PASSWORD> \
--     -v scraper_password=<DB_SCRAPER_PASSWORD> -f db/setup-local.sql
--
-- Es idempotente: si los usuarios ya existen, solo actualiza contraseñas y permisos.

\set ON_ERROR_STOP on

\if :{?app_password}
\else
  \echo 'Falta una contrasena: ejecuta psql con -v app_password=<DB_PASSWORD del .env>'
  \quit
\endif
\if :{?api_password}
\else
  \echo 'Falta una contrasena: ejecuta psql con -v api_password=<DB_API_PASSWORD del .env>'
  \quit
\endif
\if :{?scraper_password}
\else
  \echo 'Falta una contrasena: ejecuta psql con -v scraper_password=<DB_SCRAPER_PASSWORD del .env>'
  \quit
\endif

-- Usuarios: se crean si faltan y siempre se actualiza su contraseña.
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', rol, clave)
FROM (VALUES ('comparador_app', :'app_password'),
             ('comparador_api', :'api_password'),
             ('comparador_scraper', :'scraper_password')) AS usuarios(rol, clave)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol)
\gexec

SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', rol, clave)
FROM (VALUES ('comparador_app', :'app_password'),
             ('comparador_api', :'api_password'),
             ('comparador_scraper', :'scraper_password')) AS usuarios(rol, clave)
\gexec

SELECT format('CREATE DATABASE %I OWNER %I', 'comparador_dev', 'comparador_app')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'comparador_dev')
\gexec

-- Permisos en la base a la que está conectado psql (-d).
\echo 'Permisos sobre la base' :DBNAME

SELECT format('GRANT CONNECT ON DATABASE %I TO comparador_api, comparador_scraper',
              current_database())
\gexec

-- Pueden usar el esquema, pero no crear objetos en él (caso A3).
GRANT USAGE ON SCHEMA public TO comparador_api, comparador_scraper;
REVOKE CREATE ON SCHEMA public FROM comparador_api, comparador_scraper;

-- Se quitan todos los permisos y se dan solo los del contrato: así una segunda ejecución deja
-- exactamente estos permisos (caso A6).
SELECT format('REVOKE ALL ON TABLE %I FROM comparador_api, comparador_scraper', tabla)
FROM unnest(ARRAY['comercio', 'publicacion']) AS tabla
WHERE to_regclass(format('public.%I', tabla)) IS NOT NULL
\gexec

SELECT format('GRANT SELECT ON TABLE %I TO comparador_api', tabla)
FROM unnest(ARRAY['comercio', 'publicacion']) AS tabla
WHERE to_regclass(format('public.%I', tabla)) IS NOT NULL
\gexec

SELECT format('GRANT SELECT, INSERT, UPDATE ON TABLE %I TO comparador_scraper', tabla)
FROM unnest(ARRAY['comercio', 'publicacion']) AS tabla
WHERE to_regclass(format('public.%I', tabla)) IS NOT NULL
\gexec

-- Aviso si la base aún no está migrada: hay que migrar y volver a ejecutar este script.
SELECT format('Falta la tabla %s: ejecuta npm run db:migrate sobre %s y vuelve a ejecutar este script',
              tabla, current_database()) AS aviso
FROM unnest(ARRAY['comercio', 'publicacion']) AS tabla
WHERE to_regclass(format('public.%I', tabla)) IS NULL;
