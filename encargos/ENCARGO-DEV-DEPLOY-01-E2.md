# Encargo — DEV — DEPLOY-01, entrega 2

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/deploy-01-entrega-2` (sale de `feature/deploy-01-entrega-1`, que ya tiene el veredicto en verde)

1. **Documento de trabajo:** `contratos/CONTRATO-DEPLOY-01.md`, **versión v3.1** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos.
2. **Alcance: entrega 2 = secciones D, G y H.** La entrega 1 (A, B, C, E, F) ya está construida y en
   verde: no la cambies salvo lo que el contrato pida para D (por ejemplo, ampliar
   `infra/samconfig.toml`).
3. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas**
   (`infra/**`, `db/**`, `shared/**`, `api/**`, `scraper/**`, `web/**`, `package.json`,
   `package-lock.json`, `.env.example`, `.gitignore`, configuración de lint, `.nvmrc`, `.npmrc`,
   `informes/DEV-*.md`). No abras ni leas `tests/**` ni `jest.config.js`.
4. **Tarea:**
   - **D:** en `infra/template.yaml`, RDS PostgreSQL (con `DbDeletionProtection` y `DbName` como
     parámetros), el grupo de parámetros con `rds.force_ssl = 1`, el grupo de seguridad, `DB_HOST` y
     `DB_PORT` desde `!GetAtt` (reemplazan a `DbHost` y `DbPort`), el bucket y la distribución de
     CloudFront **solo si `HabilitarWeb`**, `CORS_ALLOWED_ORIGIN` y las salidas. En `dev`
     (`HabilitarWeb = false`) no existen bucket, distribución ni sus salidas.
   - **samconfig.toml:** agrega los parámetros nuevos para `dev` y `prod`; `HabilitarWeb` y
     `DbDeletionProtection` son obligatorios y distintos por entorno (v3.1).
   - **G:** `npm run deploy:dev` y `npm run deploy:prod`, con sus bloqueos `DEPLOY BLOQUEADO: …`.
   - **H:** `npm run deploy:web` (solo `prod`).
   - Los scripts se escriben en Node (funcionan en Windows) y **no fijan ningún perfil de AWS**
     (usan `AWS_PROFILE`).
5. **No toques AWS.** Prohibido ejecutar `aws`, `sam deploy` o `sam sync` contra la cuenta. Puedes
   usar `sam validate --lint --template-file infra/template.yaml` y `sam build` (el LEAD tiene SAM
   CLI en `C:\\Program Files\\Amazon\\AWSSAMCLI\\bin`). Las credenciales reales nunca van al código ni
   al chat.
6. **Entorno:** Node **22.23.4** / npm 10. Comprueba `node -v` antes de construir (si la terminal
   arranca con otra versión, usa la 22 solo para tus comandos y dilo en el informe).
7. **Sin valores fijos ni secretos:** `CLAUDE.md` y E2 del contrato.
8. **Commits:** solo de tus rutas y con el prefijo `[DEV]`. No hagas push ni merge.
9. **Informe:** `informes/DEV-DEPLOY-01-E2.md` con qué se creó, los comandos ejecutados y su
   resultado (con la versión de Node) y lo que quedó `NO VERIFICADO`.
10. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
    llegan como una nueva versión del contrato.
11. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA DEV: <resumen> — informes/DEV-DEPLOY-01-E2.md`.
