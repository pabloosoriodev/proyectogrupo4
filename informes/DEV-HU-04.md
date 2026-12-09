# Informe DEV — HU-04 Comparar precios

**Contrato:** `contratos/CONTRATO-HU-04.md` v2 y `openapi.yaml` 0.3.0 · **Rama:** `feature/hu-04-comparacion` (sale de HU-03, que incluye HU-02 y DEPLOY-01) · **Fecha:** 2026-12-08
**Estado:** API, índice, web e infra entregados. La migración se ejecutó en `comparador_test` con la confirmación del humano. **No se tocó AWS.**

## Qué se creó o cambió

| Ruta | Qué hace | Casos |
|---|---|---|
| `api/src/handlers/precios.js` | `GET /v1/productos/{id}/precios`: un precio por comercio activo (el menor para comparar; con empate la captura más reciente y luego el menor `id`), ordenado por `precioComparacion` y luego por nombre de comercio sin tildes ni mayúsculas; `producto` con `id` en texto, `nombre`, `marca` y `tamano`; `fechaCaptura` en UTC ISO 8601 y `actualizadoHoy` según `HORAS_PRECIO_VIGENTE`. `404 Producto no encontrado.` para un `id` inexistente, no numérico o sin precios activos; `503 Servicio no disponible.` ante un fallo de la base. Solo `SELECT` | A, B, C, D |
| `api/src/handlers/catalogo.js` | Agrega la ruta `GET /v1/productos/{id}/precios` a la función del catálogo | H1 |
| `api/src/devServer.js` | Resuelve rutas con parámetro (`pathParameters` y `routeKey` como API Gateway); valida `HORAS_PRECIO_VIGENTE` al arrancar. `toHttpApiEvent` conserva su firma (parámetro nuevo opcional) | H4, E2 |
| `api/src/tamano.js` | El formato de tamaño de HU-03 (D7) pasa a un módulo compartido por búsqueda y precios; sin cambio de comportamiento | B9 |
| `shared/src/precios.js` | `HORAS_PRECIO_VIGENTE` (entero mayor que 0): variable local o Parameter Store (una lectura por contenedor); vacío cuenta como falta | E1–E3 |
| `db/migrations/1796900000000_publicacion-grupo-idx.js` | Índice `publicacion_grupo_id_idx` sobre `publicacion (grupo_id)` con `CREATE INDEX CONCURRENTLY IF NOT EXISTS`; `down` solo lo quita | F1, F2 |
| `web/src/pages/ProductPage.jsx`, `web/src/api/preciosClient.js`, `web/src/App.jsx`, `web/src/styles.css` | Página `/productos/<id>` con los textos del contrato: cargando, encabezado, una fila por comercio, oferta con precio regular tachado (`<del>`), insignia `Más barato` y clase `precio--mas-barato` (todos los empatados; ninguno con un solo comercio), `Precio del dd/mm/aaaa hh:mm` en `America/Lima`, `No actualizado hoy`, `Ver en <comercio>` solo para `http`/`https` y en pestaña nueva con `rel="noopener noreferrer"`, aviso de un solo comercio, 404 y error. Una sola llamada a la API | G2–G16 |
| `web/src/components/ProductCard.jsx` | `Comparar precios` pasa de botón sin acción a enlace a `/productos/<id>` | G1 |
| `infra/template.yaml` | Evento `GET /v1/productos/{id}/precios` en `ProductosFunction`, variable `HORAS_PRECIO_VIGENTE_PARAMETER_NAME` y permiso de lectura solo sobre `/comparador/${Entorno}/HORAS_PRECIO_VIGENTE` (además de los suyos; sin acceso a las credenciales del scraper) | H1–H3, E3 |
| `.env.example` | `HORAS_PRECIO_VIGENTE=24` | E1 |

Sin dependencias nuevas. `openapi.yaml` no se tocó.

## Acciones del humano

- Añadir `HORAS_PRECIO_VIGENTE=24` al `.env` local: sin ella `npm run dev:api` no arranca (E2). (Siguen haciendo falta `UMBRAL_BUSQUEDA` y `RESULTADOS_POR_PAGINA` de HU-03.)
- En AWS, crear el parámetro `/comparador/{entorno}/HORAS_PRECIO_VIGENTE`; la plantilla no lo crea.

## Decisiones de implementación (el contrato lo dejaba a mi criterio; revisar)

- **Antigüedad en Node**: `actualizadoHoy` = (ahora − `fecha_captura`) ≤ `HORAS_PRECIO_VIGENTE` horas; con exactamente el límite, `true`.
- **`id` demasiado largo** (más de 18 dígitos) responde 404 sin consultar la base: no cabe en un `bigint`.
- **Orden por comercio**: `normalizar_texto(nombre)` (la función SQL de HU-03) y, con otro empate, el id del comercio.
- **Más barato en la web**: se compara `precioComparacion` con el mínimo de la lista; se destacan todas las filas iguales al mínimo salvo que haya una sola fila.
- **La clave de cada fila** en la web es el nombre del comercio (la API da un elemento por comercio).
- **Riesgo de TLS a RDS** (sigue sin resolverse, también afecta a esta función).

## Comandos ejecutados (Node v22.23.4 / npm 10.9.9; la terminal arranca con v24.21.0 y antepuse la 22 al `PATH` solo para mis comandos)

| Comando | Resultado |
|---|---|
| `npm run lint` (ESLint + Prettier) | OK en mis rutas |
| `npm run build --workspace web` y `npm run build:api` | OK |
| `sam.cmd validate --lint --template-file infra/template.yaml` | OK |
| `npm run db:migrate` (con confirmación del humano; `comparador_test`, `localhost:55432`) | OK: `1796900000000_publicacion-grupo-idx` aplicada |
| Script ad hoc (fuera del repo) con el handler real y el usuario `comparador_api`, y datos propios que se borraron al terminar | B1, B2, B3 (oferta contra regular), B4 y B5 (orden y empate por nombre), B6, B7 (más de 24 h → `false`), B9 (tamaño "6 x 400 g"), B10 (comercio inactivo fuera), C1/C2 (un precio por comercio: Wong con 6.00 y 5.50 muestra 5.5), C3 (misma fecha o empate: gana la más reciente), A1, A2 (`abc`, `1.5`, 30 dígitos), A3 (solo inactivos; sin publicaciones), D3 (CORS): todo con el resultado del contrato |
| `node api/src/devServer.js` sin `HORAS_PRECIO_VIGENTE`, con `0`, `abc`, `1.5` y vacía | Termina con código 1 y un log `error` que nombra la variable (E2) |
| `devServer` arrancado y consultado con `curl` | `/v1/productos/abc/precios` y `/999999/precios` → 404 con el cuerpo exacto; `/v1/health` → 200; `/v1/productos` → 400; `POST /v1/productos/130/precios` → 404 `Not Found` (H4, A5) |
| `Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima' })` con tres instantes | `2026-12-08T09:05Z` → `08/12/2026 04:05`; medianoche y 00:30 correctas (G8) |

## NO VERIFICADO

- **La página en un navegador o en jsdom**: compila y pasa lint, pero no la abrí ni la probé con el TESTER. G2 a G16 se verificaron por revisión del código y del formato de fecha, no por render.
- **D1 (base caída → 503)**: solo por revisión (el `catch` responde 503; el pool corta con `query_timeout`).
- **D4 (validar contra `openapi.yaml`)**: las respuestas siguen el esquema por construcción; no ejecuté un validador.
- **E1 con otro valor**: probé la validación de la variable y el límite de 24 h con los datos propios, pero no cambié el valor para ver cambiar B7.
- **Rendimiento (p95 < 1 s) y calidad con datos reales**; **la plantilla en AWS** y la lectura real de Parameter Store (probada solo con un lector falso en el código compartido).
- Las pruebas del TESTER no se leyeron ni se ejecutaron.
