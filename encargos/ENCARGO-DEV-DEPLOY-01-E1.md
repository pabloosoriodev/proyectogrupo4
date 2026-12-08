# Encargo — DEV — DEPLOY-01, entrega 1

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/deploy-01-entrega-1` (sale de `feature/hu-02-agrupacion`, porque ambas tocan `infra/template.yaml` y `shared/src/config.js`)

1. **Documento de trabajo:** `contratos/CONTRATO-DEPLOY-01.md`, **versión v3** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos.
2. **Alcance: entrega 1 = secciones A, B, C, E y F.** No construyas todavía D, G ni H (RDS, S3,
   CloudFront, `deploy:*`): son de la entrega 2. De `samconfig.toml` hazlo con los parámetros que
   existen **hoy** y con los dos entornos (`dev` en `us-east-2`, `prod` en `us-east-1`, caso E1).
3. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas**
   (`infra/**`, `db/**`, `shared/**`, `api/**`, `scraper/**`, `web/**`, `package.json`,
   `package-lock.json`, `.env.example`, `.gitignore`, configuración de lint, `.nvmrc`, `.npmrc`,
   `informes/DEV-*.md`). No abras ni leas `tests/**` ni `jest.config.js`.
4. **Tarea:** SEC-01 (usuarios `comparador_api` y `comparador_scraper` en `db/setup-local.sql`,
   variables `DB_API_*` y `DB_SCRAPER_*`, y en AWS `DB_CREDENTIALS_PARAMETER` con permiso de
   lectura solo sobre el propio parámetro), SEC-02 (throttling y concurrencia reservada como
   parámetros de la plantilla, con `0` = sin reserva), `samconfig.toml`, `.nvmrc`, `.npmrc` con
   `engine-strict=true` y `engines`. **Los parámetros de Parameter Store y los de la plantilla
   llevan el entorno** (`/comparador/${Entorno}/...`, D10). Sin valores fijos ni secretos.
5. **Migraciones y base de datos:** `setup-local.sql` es idempotente (A6). **No lo ejecutes tú:** lo
   ejecuta el LEAD como `postgres` en el contenedor local de pruebas (decisión 13). Si cambias el
   esquema, pide confirmación al humano antes de `npm run db:migrate` (`CLAUDE.md`).
6. **No toques AWS.** Nada de `aws`, `sam deploy` ni credenciales reales; la unidad se verifica con
   la plantilla, `sam validate` si lo tienes y pruebas con `sam` y `aws` falsos.
7. **Entorno:** el contrato exige Node 22.23.4 / npm 10. Comprueba `node -v` y dilo en tu informe;
   si no puedes cambiar de versión, deja constancia y no lo des por verificado.
8. **HU-02:** esta rama parte de `feature/hu-02-agrupacion`. No cambies la agrupación ni las
   pruebas de HU-02.
9. **Commits:** solo de tus rutas y con el prefijo `[DEV]`. No hagas push ni merge.
10. **Informe:** `informes/DEV-DEPLOY-01-E1.md` con qué se creó, los comandos ejecutados y su
    resultado (con la versión de Node) y lo que quedó `NO VERIFICADO`.
11. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
    llegan como una nueva versión del contrato.
12. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA DEV: <resumen> — informes/DEV-DEPLOY-01-E1.md`.
