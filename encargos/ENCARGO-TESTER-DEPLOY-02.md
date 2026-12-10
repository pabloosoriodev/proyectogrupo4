# Encargo — TESTER — DEPLOY-02

**De:** LEAD · **Fecha:** 2026-12-09 · **Rama:** `feature/deploy-02` (sale de `chore/deploy-plan-dev`, que contiene el contrato)

1. **Documento de trabajo:** `contratos/CONTRATO-DEPLOY-02.md`, **versión v2** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos.
2. **Alcance:** secciones A, B y C (casos A1–A6, B1–B9, C1–C2) y las decisiones 1 a 7.
3. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas:**
   `tests/**`, `tests/fixtures/**`, `jest.config.js`, `informes/TESTER-*.md`. No abras ni leas las
   rutas del DEV (`db/**`, `infra/**`, `shared/**`, `scraper/**`, `api/**`, `web/**`, …).
4. **Tarea:** pruebas de caja negra de `db/setup-aws.sql` ejecutado con `psql` contra el PostgreSQL
   local, y de `npm run db:check -- --permisos`.
   - Simula al maestro con un rol `CREATEROLE` **sin** superusuario (decisión 6). No uses
     `postgres` para ejecutar el script.
   - Los roles `comparador_api`, `comparador_scraper` y `comparador_migraciones` son del cluster,
     no de la base: las pruebas deben dejar el cluster como lo encontraron (o usar nombres
     aislados solo si el contrato lo permite; si no lo dice, pregúntalo).
   - Los permisos se observan con `has_table_privilege`, `pg_default_acl` y `pg_roles`, y
     conectándote como cada usuario (códigos `42501`).
5. **Base de datos:** usa `comparador_test` del contenedor local (`DB_PORT=55432` en el `.env`; no
   lo cambies). **Nunca** se llama a AWS.
6. **Entorno:** Node 22.23.4; comprueba `node -v` e indícalo en el informe.
7. **Commits:** solo de tus rutas y con el prefijo `[TESTER]`. No hagas push ni merge.
8. **Informe:** `informes/TESTER-DEPLOY-02.md` con la tabla caso del contrato → prueba, cómo se
   ejecutan y qué quedó `NO VERIFICADO` / `NO EJECUTADO`.
9. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
   llegan como una nueva versión del contrato.
10. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA TESTER: <resumen> — informes/TESTER-DEPLOY-02.md`.
