# Encargo — DEV — DEPLOY-01, entrega 3

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/deploy-01-entrega-3` (sale de `main` `0a0d410`
con el contrato v3.3; las entregas 1 y 2 ya están en `main` con veredicto en verde)

1. **Documento de trabajo:** `contratos/CONTRATO-DEPLOY-01.md`, **versión v3.3** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos.
2. **Alcance: entrega 3 = sección I** (casos I1–I9, conexión TLS a RDS con verificación del
   certificado; decisiones 20 y 21). Las entregas 1 y 2 ya están construidas y en verde: no las
   cambies, salvo lo que la sección I pida.
3. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas**
   (`infra/**`, `db/**`, `shared/**`, `api/**`, `scraper/**`, `web/**`, `package.json`,
   `package-lock.json`, `.env.example`, `.gitignore`, configuración de lint, `.nvmrc`, `.npmrc`,
   `informes/DEV-*.md`). No abras ni leas `tests/**` ni `jest.config.js`.
4. **Tarea:**
   - **I1:** `infra/certs/rds-global-bundle.pem`, descargado de la URL oficial de AWS. En el informe
     anota la URL, la fecha y el SHA-256. Solo certificados públicos, sin claves privadas.
   - **I2, I3 e I6:** con `DB_SSL=true`, la conexión verifica el certificado (`rejectUnauthorized: true`)
     con el bundle del repo, o con el archivo de `DB_SSL_CA_PATH` si está definido. Nunca `false`.
     Con `DB_SSL=false`, todo sigue como hoy.
   - **I7:** la misma lógica para la API, el orquestador, el scraper, `db:migrate` y `db:check`.
   - **I8:** el bundle queda dentro de los artefactos de `build:api` y `build:scraper`.
   - **I9:** `.env.example` documenta `DB_SSL` y `DB_SSL_CA_PATH`.
5. **No toques AWS.** Prohibido ejecutar `aws`, `sam deploy` o `sam sync` contra la cuenta. Puedes usar
   `sam validate --lint --template-file infra/template.yaml` y `sam build`. La única descarga
   permitida es el bundle público de I1.
6. **Base local:** es el PostgreSQL 16 nativo de esta máquina (`DB_PORT` del `.env`), **sin SSL**. No
   cambies su configuración ni crees roles ni extensiones. Si necesitas algo de la base, pregúntalo.
7. **Entorno:** Node **22.23.4** / npm 10. Comprueba `node -v` antes de construir. Si la terminal
   arranca con otra versión, usa la 22 solo para tus comandos y dilo en el informe.
8. **Resiliencia y valores fijos:** `CLAUDE.md`. Ninguna ruta, URL ni secreto queda fijo en el
   código fuera de lo que el contrato nombra.
9. **Commits:** solo de tus rutas y con el prefijo `[DEV]`. No hagas push ni merge.
10. **Informe:** `informes/DEV-DEPLOY-01-E3.md` con lo que se creó, los comandos ejecutados y su
    resultado (con la versión de Node) y lo que quedó `NO VERIFICADO`.
11. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
    llegan como una nueva versión del contrato.
12. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA DEV: <resumen> — informes/DEV-DEPLOY-01-E3.md`.
