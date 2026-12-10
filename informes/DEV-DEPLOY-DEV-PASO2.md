# Informe DEV — DEPLOY dev, paso 2 (usuarios de la base y credenciales)

Fecha: 2026-12-10 · Entorno: `dev` · Cuenta 467763720710 · `us-east-2` · Perfil `AGENT-DEVELOPER-DMC`
Documentos: `DEPLOY-PLAN.md` ("Orden de acciones en dev", paso 2), `contratos/CONTRATO-DEPLOY-02.md` v2.1.

## Qué se hizo

1. Se generaron tres contraseñas aleatorias de 256 bits (`crypto.randomBytes`, base64url), solo en
   variables de entorno del proceso.
2. Se guardaron como `SecureString` (tier estándar, clave KMS por defecto) en Parameter Store, con el
   formato JSON `{ "user", "password" }` que lee la plantilla (`DB_CREDENTIALS_PARAMETER`):
   - `/comparador/dev/db/api` (usuario `comparador_api`), versión 1.
   - `/comparador/dev/db/scraper` (usuario `comparador_scraper`), versión 1.
3. Se ejecutó `db/setup-aws.sql` con `psql` 17.12 como `comparador_admin` (contraseña leída de
   Secrets Manager, `sslmode=require`), con las tres contraseñas por `-v`. Terminó sin errores
   (`ON_ERROR_STOP`).

No se ejecutó `db:migrate`, ni snapshot, ni carga de comercios/umbrales, ni smoke tests, ni el
orquestador.

## Verificación (sin mostrar secretos)

- `pg_roles`: `comparador_api`, `comparador_scraper` y `comparador_migraciones` existen, sin
  superusuario, sin `CREATEDB` ni `CREATEROLE`.
- Dueño de la base `comparador_dev`: `comparador_migraciones`; dueño del esquema `public`:
  `pg_database_owner` (es decir, el dueño de la base).
- `pg_default_acl`: reglas `FOR ROLE comparador_migraciones` (tablas): API `r`, scraper `arw`
  (B9). No hay reglas para `comparador_app`.
- `npm run db:check -- --permisos` (con `DB_SSL=true`): "Permisos correctos", 0 tablas. Se ejecutó
  con el usuario maestro porque no se conserva la contraseña de migraciones (ver abajo); la
  comprobación solo consulta privilegios.

## Pendiente / requiere decisión del LEAD

- **Contraseña de `comparador_migraciones`:** el contrato solo documenta los parámetros `api` y
  `scraper`; no dice dónde guardar la de migraciones. No se improvisó: se generó, se aplicó al rol y
  **no se guardó en ningún sitio**. Para el paso 3 (`db:migrate`) hay que elegir una de:
  (a) volver a ejecutar `db/setup-aws.sql` (idempotente) con una contraseña nueva que se pase solo por
  entorno a `db:migrate`; o (b) definir un parámetro (p. ej. `/comparador/dev/db/migraciones`) y,
  en su caso, su contrato. Ninguna Lambda lo necesita.
- `db:check`/`db:migrate` contra RDS requieren `DB_SSL=true` (y `DB_SSL_CA_PATH` si se quiere
  verificar el certificado con el bundle de RDS); sin SSL el RDS rechaza la conexión.
- La contraseña maestra de RDS rota (~7 días): leerla siempre del secreto `rds!db-fcbc232a-…`.
- Este paso no cambia código ni el arnés de pruebas.

## Variables de entorno nuevas

Ninguna.
