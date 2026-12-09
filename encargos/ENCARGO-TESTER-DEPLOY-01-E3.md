# Encargo — TESTER — DEPLOY-01, entrega 3

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/deploy-01-entrega-3`

1. **Documento de trabajo:** `contratos/CONTRATO-DEPLOY-01.md`, **versión v3.3** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos.
2. **Alcance: entrega 3 = sección I** (casos I1–I9, conexión TLS a RDS con verificación del
   certificado; decisiones 20 y 21). Las entregas 1 y 2 ya están en verde: reutiliza tus ayudantes de
   `tests/helpers/` y `tests/fixtures/deploy01/`.
3. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas:**
   `tests/**`, `tests/fixtures/**`, `jest.config.js`, `informes/TESTER-*.md`. No abras ni leas las
   rutas del DEV (`infra/**`, `db/**`, `shared/**`, `scraper/**`, `api/**`, `web/**`, …).
4. **Tarea:** pruebas de caja negra:
   - **I1:** el archivo `infra/certs/rds-global-bundle.pem` existe y contiene solo bloques
     `-----BEGIN CERTIFICATE-----`, sin claves privadas. Puedes leer ese archivo: es la salida que
     nombra el contrato.
   - **I3, I4 e I5:** con un **servidor TLS de prueba propio**, levantado por la prueba con una CA y
     certificados generados en `tests/fixtures/`, y con `DB_SSL_CA_PATH` (decisión 21).
     - I4: si el certificado lo firmó otra CA, la conexión falla con un error de certificado y no se
       envía ninguna consulta.
     - I5: si lo firmó la CA configurada, la conexión funciona y `SELECT 1` responde.
   - **I2:** con `DB_SSL=true` y sin `DB_SSL_CA_PATH`, la verificación sigue activa.
   - **I6:** con `DB_SSL=false`, la conexión va sin SSL, como hoy, contra `comparador_test`.
   - **I7:** la misma conducta para la API, el orquestador, el scraper, `db:migrate` y `db:check`, por
     sus comandos o puntos de entrada públicos.
   - **I8:** el bundle está dentro de los artefactos de `npm run build:api` y `npm run build:scraper`.
   - **I9:** `.env.example` documenta `DB_SSL` y `DB_SSL_CA_PATH`.
5. **Nunca se llama a AWS real.** Los certificados de prueba son tuyos y viven en `tests/fixtures/`.
   Ninguna clave privada de prueba se usa fuera de las pruebas.
6. **Base local:** es el PostgreSQL 16 nativo de esta máquina, `comparador_test` (`DB_PORT` del
   `.env`), **sin SSL**. No cambies su configuración ni crees tablas, roles ni extensiones. Nunca
   toques `comparador_dev`. Si un caso solo se puede probar cambiando la base, déjalo como
   `NO EJECUTADO` y explica por qué.
7. **Entorno:** el contrato exige Node 22.23.4. Comprueba `node -v` e indícalo en el informe.
8. **Commits:** solo de tus rutas y con el prefijo `[TESTER]`. No hagas push ni merge.
9. **Informe:** `informes/TESTER-DEPLOY-01-E3.md` con la tabla caso del contrato → prueba, cómo se
   ejecutan y qué quedó `NO VERIFICADO` / `NO EJECUTADO`.
10. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
    llegan como una nueva versión del contrato.
11. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA TESTER: <resumen> — informes/TESTER-DEPLOY-01-E3.md`.
