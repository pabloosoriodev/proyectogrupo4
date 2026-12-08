# Encargo — DEV — HU-03

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/hu-03-busqueda` (sale de `feature/hu-02-agrupacion`)

1. **Documento de trabajo:** `contratos/CONTRATO-HU-03.md`, **versión v3** (Aprobado) y el contrato de la
   API `openapi.yaml` v0.2.0. Léelos completos. Son la única spec: no leas otros encargos.
2. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas**
   (`api/**`, `shared/**`, `scraper/**` solo para los casos I5 e I6, `web/**`, `db/**`, `infra/**`,
   `package.json`, `package-lock.json`, `.env.example`, configuración de lint, `informes/DEV-*.md`).
   **No toques `openapi.yaml`** (es del LEAD). No abras ni leas `tests/**` ni `jest.config.js`.
3. **Tarea (secciones A a K del contrato):**
   - **API:** `GET /v1/productos` y `GET /v1/categorias`, con la validación, la regla de coincidencia,
     los filtros, el orden, la paginación, `marcas` y los errores exactos del contrato. Handlers en
     `api/src/handlers/`, registrados también en `api/src/devServer.js`.
   - **Datos:** migración nueva (tabla `categoria`, `producto_grupo.categoria_id` y `marca_display`,
     extensión `unaccent`, índice de búsqueda), y el cambio del scraper para completar categoría y marca
     al crear un grupo (I5 e I6). Los grupos existentes se completan en la migración (I7).
   - **Web:** reemplaza el maquetado de `web/src/pages/SearchPage.jsx` por la página real de la sección J,
     con los textos exactos. Retira los datos de ejemplo (`web/src/data/searchResultsSample.js`).
   - **Infra:** `ProductosFunction` en `infra/template.yaml` con las dos rutas, credencial
     `/comparador/${Entorno}/db/api`, parámetros de Parameter Store y `ProductosReservedConcurrency`
     (sección K). Variables nuevas en `.env.example`.
4. **Base de datos:** la migración debe ser **no bloqueante** (`CONCURRENTLY`, clave foránea `NOT VALID` y
   luego validada). **Antes de ejecutar `npm run db:migrate`, pide confirmación explícita al humano en
   tu ventana** (`CLAUDE.md`). La extensión `unaccent` ya existe en `comparador_dev` y `comparador_test`
   (la creó el LEAD en el contenedor local). El usuario de la API es solo de lectura: no le des permisos de
   escritura.
5. **No toques AWS.** Prohibido ejecutar `aws` o `sam deploy`. Puedes usar `sam validate` y `sam build`.
6. **Entorno:** Node **22.23.4** / npm 10 (si la terminal arranca con otra versión, antepone
   `C:\Users\USER\AppData\Local\nvm\v22.23.4` al `PATH` solo para tus comandos y dilo en el informe).
   SAM CLI está en `C:\Program Files\Amazon\AWSSAMCLI\bin`. La base local de pruebas es el contenedor
   `comparador-pg-test` (puerto 55432).
7. **HU-02:** no cambies la agrupación ni sus pruebas más allá de I5, I6 e I8.
8. **Sin valores fijos ni secretos:** `CLAUDE.md` y H5 del contrato.
9. **Commits:** solo de tus rutas y con el prefijo `[DEV]`. No hagas push ni merge.
10. **Informe:** `informes/DEV-HU-03.md` con qué se creó, los comandos ejecutados y su resultado (con la
    versión de Node) y lo que quedó `NO VERIFICADO`.
11. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas llegan
    como una nueva versión del contrato.
12. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA DEV: <resumen> — informes/DEV-HU-03.md`.
