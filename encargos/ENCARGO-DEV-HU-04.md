# Encargo — DEV — HU-04

**De:** LEAD · **Fecha:** 2026-12-09 · **Rama:** `feature/hu-04-comparacion` (sale de `feature/hu-03-busqueda`, que ya incluye HU-02 y DEPLOY-01)

1. **Documento de trabajo:** `contratos/CONTRATO-HU-04.md`, **versión v2** (Aprobado) y el contrato de la
   API `openapi.yaml` v0.3.0. Léelos completos. Son la única spec: no leas otros encargos.
2. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas**
   (`api/**`, `shared/**`, `web/**`, `db/**`, `infra/**`, `package.json`, `package-lock.json`,
   `.env.example`, configuración de lint, `informes/DEV-*.md`). **No toques `openapi.yaml`** (es del
   LEAD). No abras ni leas `tests/**` ni `jest.config.js`.
3. **Tarea (secciones A a H del contrato):**
   - **API:** `GET /v1/productos/{id}/precios`: un precio por comercio activo (el de menor precio para
     comparar; empate por `fecha_captura` más reciente y luego `id`), ordenado por `precioComparacion` y
     luego por nombre de comercio, con `actualizadoHoy` según `HORAS_PRECIO_VIGENTE`. 404, 503 y los
     mensajes exactos del contrato. Se agrega a `api/src/handlers/catalogo.js` y a
     `api/src/devServer.js` (la ruta tiene un parámetro: el servidor local debe resolverlo).
   - **Datos:** migración nueva con el índice sobre `publicacion (grupo_id)` creado `CONCURRENTLY`
     (sección F). **Antes de ejecutar `npm run db:migrate`, pide confirmación explícita al humano en tu
     ventana** (`CLAUDE.md`). El usuario de la API es solo de lectura: no le des permisos de escritura.
   - **Web:** la página `/productos/<id>` con los textos exactos de la sección G, el enrutado dinámico en
     `web/src/App.jsx` y el enlace `Comparar precios` en `web/src/components/ProductCard.jsx`
     (`/productos/<id>`). Solo un enlace `http` o `https`; abre en pestaña nueva.
   - **Infra:** la ruta en `infra/template.yaml` atendida por `ProductosFunction`, el parámetro
     `/comparador/${Entorno}/HORAS_PRECIO_VIGENTE` y su permiso de lectura (sección H). Variable nueva en
     `.env.example`.
4. **No toques AWS.** Prohibido ejecutar `aws` o `sam deploy`. Puedes usar `sam validate` y `sam build`.
5. **Entorno:** Node **22.23.4** / npm 10 (si la terminal arranca con otra versión, antepón
   `C:\Users\USER\AppData\Local\nvm\v22.23.4` al `PATH` solo para tus comandos y dilo en el informe).
   SAM CLI está en `C:\Program Files\Amazon\AWSSAMCLI\bin`. La base local de pruebas es el contenedor
   `comparador-pg-test` (puerto 55432).
6. **HU-01 a HU-03:** no cambies su comportamiento más allá de lo que pide el contrato (el botón de la
   tarjeta y la ruta nueva en la función del catálogo).
7. **Sin valores fijos ni secretos:** `CLAUDE.md` y E4 del contrato.
8. **Commits:** solo de tus rutas y con el prefijo `[DEV]`. No hagas push ni merge.
9. **Informe:** `informes/DEV-HU-04.md` con qué se creó, los comandos ejecutados y su resultado (con la
   versión de Node) y lo que quedó `NO VERIFICADO`.
10. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas llegan
    como una nueva versión del contrato.
11. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA DEV: <resumen> — informes/DEV-HU-04.md`.
