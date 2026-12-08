-- Crea las bases y los usuarios de desarrollo LOCAL (aclaración 18 de SPRINT0.md; DEPLOY-01, SEC-01).
-- Solo para el PostgreSQL 16 local; no se ejecuta en AWS.
-- Las contraseñas no viven en este archivo: entran como variables de psql. Ejecutar como `postgres`:
--
--   psql -U postgres -h localhost -p 5432 \
--     -v app_password=<DB_PASSWORD> -v api_password=<DB_API_PASSWORD> \
--     -v scraper_password=<DB_SCRAPER_PASSWORD> -f db/setup-local.sql
--
-- Por defecto prepara `comparador_dev`; para otra base (p. ej. las pruebas de integración) añade
-- `-v db_name=comparador_test` y vuelve a ejecutarlo.
--
-- Usuarios:
--   comparador_app      dueño de la base y de las tablas; lo usan db:migrate y db:check.
--   comparador_api      solo SELECT.
--   comparador_scraper  SELECT, INSERT y UPDATE (no DELETE).
-- Ninguno de los dos últimos puede crear ni cambiar tablas.
--
-- Es idempotente: si los usuarios o la base ya existen, solo actualiza contraseñas y permisos.
-- Los permisos de las tablas que ya existen se aplican ahora y los de las tablas que cree
-- comparador_app más adelante, por privilegios por defecto. Vuelve a ejecutarlo después de la
-- primera migración: así quitan el acceso a `pgmigrations`, que se crea en ese momento.

\set ON_ERROR_STOP on

\if :{?app_password}
\else
  \echo 'Falta la contrasena: ejecuta psql con -v app_password=<DB_PASSWORD del .env>'
  \quit
\endif
\if :{?api_password}
\else
  \echo 'Falta la contrasena: ejecuta psql con -v api_password=<DB_API_PASSWORD del .env>'
  \quit
\endif
\if :{?scraper_password}
\else
  \echo 'Falta la contrasena: ejecuta psql con -v scraper_password=<DB_SCRAPER_PASSWORD del .env>'
  \quit
\endif
\if :{?db_name}
\else
  \set db_name comparador_dev
\endif

-- Usuarios (son del servidor, no de una base).
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'comparador_app', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'comparador_app')
\gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', 'comparador_app', :'app_password')
\gexec

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'comparador_api', :'api_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'comparador_api')
\gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', 'comparador_api', :'api_password')
\gexec

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', 'comparador_scraper', :'scraper_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'comparador_scraper')
\gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', 'comparador_scraper', :'scraper_password')
\gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'db_name', 'comparador_app')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db_name')
\gexec

-- Permisos dentro de la base elegida.
\connect :db_name

-- Nadie crea objetos en el esquema público salvo su dueño (A3).
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM comparador_api, comparador_scraper;
GRANT USAGE ON SCHEMA public TO comparador_api, comparador_scraper;

-- Se parte de cero para que volver a ejecutar el script también quite permisos de más.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM comparador_api, comparador_scraper;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO comparador_api;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO comparador_scraper;

-- Tablas que cree comparador_app en el futuro (migraciones).
ALTER DEFAULT PRIVILEGES FOR ROLE comparador_app IN SCHEMA public
  REVOKE ALL ON TABLES FROM comparador_api, comparador_scraper;
ALTER DEFAULT PRIVILEGES FOR ROLE comparador_app IN SCHEMA public
  GRANT SELECT ON TABLES TO comparador_api;
ALTER DEFAULT PRIVILEGES FOR ROLE comparador_app IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO comparador_scraper;

-- El historial de migraciones solo lo toca comparador_app.
SELECT format('REVOKE ALL ON TABLE %I FROM comparador_api, comparador_scraper', 'pgmigrations')
WHERE to_regclass('public.pgmigrations') IS NOT NULL
\gexec
