# Encargo — TESTER — HU-03

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/hu-03-busqueda`

1. **Documento de trabajo:** `contratos/CONTRATO-HU-03.md`, **versión v3** (Aprobado) y el contrato de la
   API `openapi.yaml` v0.2.0. Léelos completos. Son la única spec: no leas otros encargos.
2. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas:**
   `tests/**`, `tests/fixtures/**`, `jest.config.js`, `informes/TESTER-*.md`. **No toques `openapi.yaml`.**
   No abras ni leas las rutas del DEV (`api/**`, `shared/**`, `scraper/**`, `web/**`, `db/**`,
   `infra/**`, …).
3. **Tarea:** pruebas de caja negra para todos los casos del contrato (A, B, C, D, E, F, G, H, I, J y K),
   sobre la interfaz observable:
   - **API:** `GET /v1/productos` y `GET /v1/categorias` contra la API local (`npm run dev:api`, como en
     las pruebas de salud), con los datos que **tú preparas por `INSERT`** en `comercio`, `publicacion`,
     `producto_grupo` y `categoria` de `comparador_test`. Las respuestas 200, 400 y 503 se validan contra
     el esquema de `openapi.yaml` (ya hay herramientas para eso en `tests/helpers/` y `tests/fixtures/`).
   - **Web:** la página `/buscar` con **jest + jsdom**, con `fetch` falso (nunca la API real). Reemplaza
     las pruebas del maquetado estático del Sprint 0 (`tests/web/maquetadoBuscar.test.js`, DoD 18 a 20),
     que dejan de ser ciertas.
   - **Base de datos, plantilla y configuración:** la migración (tabla `categoria`, columnas nuevas,
     extensión `unaccent`, índices) por consulta al catálogo; la plantilla `infra/template.yaml` por lectura
     del YAML (casos K1 a K3); variables `UMBRAL_BUSQUEDA` y `RESULTADOS_POR_PAGINA` (H1 a H3).
   Los casos que solo se verifican por revisión van al informe con la revisión sugerida.
4. **Valores de similitud:** B7 usa un par de término y nombre con similitud intermedia: **cálculalo con
   `pg_trgm` real** en `comparador_test` y no ajustes el contrato si no coincide: escribe la pregunta.
5. **Base de datos:** las pruebas que necesitan las tablas y columnas nuevas quedan escritas y se marcan
   `NO EJECUTADAS` hasta que la migración del DEV esté aplicada (la aplica el DEV o el LEAD, con
   confirmación del humano). No crees tablas ni extensiones tú. `unaccent` ya existe en
   `comparador_test`. La base es el contenedor local (`DB_PORT=55432` en el `.env`; no lo cambies).
   Las pruebas no deben depender de lo que haya en el `.env` del usuario.
6. **No llames a AWS** en ninguna prueba.
7. **Entorno:** el proyecto exige Node 22.23.4; comprueba `node -v` e indícalo en el informe (si es otra,
   antepone `C:\Users\USER\AppData\Local\nvm\v22.23.4` al `PATH` solo para tus comandos).
8. **Commits:** solo de tus rutas y con el prefijo `[TESTER]`. No hagas push ni merge.
9. **Informe:** `informes/TESTER-HU-03.md` con la tabla caso del contrato → prueba, cómo se ejecutan y qué
   quedó `NO VERIFICADO` / `NO EJECUTADO`.
10. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas llegan
    como una nueva versión del contrato.
11. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA TESTER: <resumen> — informes/TESTER-HU-03.md`.
