# Encargo — DEV — DEPLOY-02

**De:** LEAD · **Fecha:** 2026-12-09 · **Rama:** `feature/deploy-02` (sale de `chore/deploy-plan-dev`, que contiene el contrato)

1. **Documento de trabajo:** `contratos/CONTRATO-DEPLOY-02.md`, **versión v2** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos.
2. **Alcance:** secciones A, B y C y las decisiones 1 a 7.
3. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas**
   (`db/**`, `infra/**`, `shared/**`, `api/**`, `scraper/**`, `web/**`, `package.json`,
   `package-lock.json`, `.env.example`, configuración de lint, `informes/DEV-*.md`). No abras ni
   leas `tests/**` ni `jest.config.js`.
4. **Tarea:**
   - **`db/setup-aws.sql`:** crea o actualiza `comparador_api`, `comparador_scraper` y
     `comparador_migraciones` con los permisos de la sección B; contraseñas por variable de `psql`
     (A1–A2); `db_name` elegible, sin crear la base (A3, A6); idempotente y con `ON_ERROR_STOP`
     (A4–A5); traspaso de la base y de `public` a `comparador_migraciones` y `ALTER DEFAULT
     PRIVILEGES FOR ROLE comparador_migraciones` (decisión 2, B9). Toma `db/setup-local.sql` como
     modelo, sin copiar lo que el contrato descarta (no crea `comparador_app` ni la base).
   - **`npm run db:check -- --permisos`:** verificación de C1–C2 con `has_table_privilege`
     (decisión 5). La estructura interna es tuya.
   - **Documenta** en `.env.example` solo nombres de variables, sin valores reales.
5. **No toques AWS.** Prohibido ejecutar `aws`, `sam deploy` o `psql` contra el RDS. Las pruebas
   propias corren solo contra el PostgreSQL local. Ninguna contraseña va en archivos.
6. **Entorno:** Node **22.23.4** / npm 10. Comprueba `node -v` antes de construir.
7. **Migraciones no bloqueantes:** `CLAUDE.md` §9. El script no debe tomar bloqueos largos sobre
   tablas.
8. **Commits:** solo de tus rutas y con el prefijo `[DEV]`. No hagas push ni merge.
9. **Informe:** `informes/DEV-DEPLOY-02.md` con qué se creó, los comandos ejecutados y su resultado
   (con la versión de Node) y lo que quedó `NO VERIFICADO`.
10. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
    llegan como una nueva versión del contrato.
11. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA DEV: <resumen> — informes/DEV-DEPLOY-02.md`.
