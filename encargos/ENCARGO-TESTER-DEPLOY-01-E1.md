# Encargo — TESTER — DEPLOY-01, entrega 1

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/deploy-01-entrega-1`

1. **Documento de trabajo:** `contratos/CONTRATO-DEPLOY-01.md`, **versión v3** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos.
2. **Alcance: entrega 1 = secciones A, B, C, E y F.** No escribas pruebas de D, G ni H (entrega 2).
   El caso E1 incluye los dos entornos (`dev` en `us-east-2` y `prod` en `us-east-1`).
3. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas:**
   `tests/**`, `tests/fixtures/**`, `jest.config.js`, `informes/TESTER-*.md`. No abras ni leas las
   rutas del DEV (`infra/**`, `db/**`, `shared/**`, `scraper/**`, `api/**`, `web/**`, …).
4. **Tarea:** pruebas de caja negra de los casos A1–A6, B1–B5, C1–C4, E1–E2 y F1–F3:
   - A: permisos de `comparador_api` y `comparador_scraper` en la base de pruebas;
   - B, C, E: lectura del YAML de la plantilla (`infra/template.yaml`) y de `infra/samconfig.toml`
     con las etiquetas de CloudFormation, sin llamar a AWS;
   - F: `.nvmrc`, `engines` y `.npmrc`.
   Los casos que solo se verifican por revisión van al informe con la revisión sugerida.
5. **Base de datos:** la base de pruebas es el contenedor local (`DB_PORT=55432` en el `.env`; no lo
   cambies). Los usuarios nuevos los crea el LEAD con `setup-local.sql` (decisión 13); mientras no
   existan, A1–A4 quedan escritas y se marcan `NO EJECUTADAS`. No crees tablas, roles ni extensiones.
   Las pruebas no deben depender de lo que haya en el `.env` del usuario (usa el aislamiento que ya
   hiciste en HU-02).
6. **No llames a AWS** en ninguna prueba: `sam` y `aws` son falsos en el `PATH` (cuando aplique).
7. **Commits:** solo de tus rutas y con el prefijo `[TESTER]`. No hagas push ni merge.
8. **Informe:** `informes/TESTER-DEPLOY-01-E1.md` con la tabla caso del contrato → prueba, cómo se
   ejecutan y qué quedó `NO VERIFICADO` / `NO EJECUTADO`.
9. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
   llegan como una nueva versión del contrato.
10. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA TESTER: <resumen> — informes/TESTER-DEPLOY-01-E1.md`.
