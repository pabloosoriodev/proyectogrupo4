# Veredicto — HU-04 Comparar precios de un producto entre comercios

**Fecha:** 2026-12-09 · **LEAD** · **Rama:** `feature/hu-04-comparacion` (sale de `feature/hu-03-busqueda`, que incluye HU-02 y DEPLOY-01)
**Spec:** `contratos/CONTRATO-HU-04.md` **v2** (aprobado por el humano el 2026-12-09) y `openapi.yaml` **0.3.0**
**Entregas:**
- DEV `c78aec8` — `informes/DEV-HU-04.md`
- TESTER `e30c185` — `informes/TESTER-HU-04.md` (pruebas en `823ab4f`; vuelta 1 en `e30c185`)

## Resultado

**🟢 Cumple (vuelta 1 resuelta).** Todos los casos de las secciones A a H están en verde, por prueba o por revisión.
La vuelta 1 fue al TESTER (formato y una prueba mal planteada); no hubo devolución al DEV. Quedan NO VERIFICADO lo que
depende de AWS y de un navegador real, y las decisiones del DEV por aceptar por el humano.

## Cómo se verificó

Todo con **Node v22.23.4 / npm 10.9.9** (antepuesto solo a los comandos del LEAD) y **SAM CLI 1.174.1**, en la carpeta del
proyecto, contra `comparador_test` (contenedor local `postgres:16`).

| Comando | Resultado |
|---|---|
| `npm run lint` | código 0 |
| `npm run test` | código 0 — 12 suites, **131 pasan y 1 omitida** (F3 de DEPLOY-01, solo corre con un Node fuera de `engines`) |
| `npm run test:integration` | código 0 — 22 suites, **381/381** |
| `sam validate --lint --template-file infra/template.yaml` | "is a valid SAM Template" |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| Verificación independiente del LEAD con el handler real y datos sembrados (ver abajo) | coincide con el contrato |

Total: **512 pruebas pasan** (131 unitarias y 381 de integración). El TESTER informa 513 con su recuento.

## Matriz de trazabilidad (contrato v2 → evidencia)

| Casos | Resultado | Evidencia |
|---|---|---|
| A1–A5 inexistente, `id` no numérico, sin precios activos, sin autenticación, otro método | 🟢 | `tests/integration/hu04/precios.test.js`; verificación del LEAD con `id` inexistente, `abc`, `1.5` y `99999999999999999999` (404) y `POST` (404 `Not Found`) |
| B1–B10 forma, campos, precio para comparar, orden, empate, fecha, `actualizadoHoy`, enlace, datos del producto, inactivos | 🟢 | `precios.test.js`; el LEAD comprobó oferta 5.00 contra regular 7.00, orden 5 antes que 5.5, y comercio inactivo ausente |
| C1–C4 un precio por comercio y empates | 🟢 | `precios.test.js`; el LEAD sembró dos publicaciones del mismo comercio (6.00 y oferta 5.00) y la respuesta trae **un** elemento con 5.00 |
| B7 / E1 antigüedad y `HORAS_PRECIO_VIGENTE` | 🟢 | `precios.test.js`; el LEAD comprobó hace 23 h → `actualizadoHoy` verdadero y hace 30 h → falso |
| D1–D5 base caída, solo lectura, CORS, contrato OpenAPI, scrapers fallando | 🟢 | `precios.test.js` (respuestas 200, 404 y 503 contra `openapi.yaml`) |
| E2–E4 variable inválida, en AWS, sin valores fijos | 🟢 | `precios.test.js`, `tests/unit/hu04/plantilla.test.js`; `shared/src/precios.js:8-20`; `infra/template.yaml:316` y `:325` |
| F1–F3 índice y migración | 🟢 | `db/migrations/1796900000000_publicacion-grupo-idx.js:8-17` (`CREATE INDEX CONCURRENTLY IF NOT EXISTS`; `down` con `DROP INDEX CONCURRENTLY`); en `comparador_test` existe `publicacion_grupo_id_idx` y `pgmigrations` registra `1796900000000_publicacion-grupo-idx` |
| G1 botón `Comparar precios` → enlace | 🟢 | `tests/web/buscar.test.js` y `tests/web/producto.test.js` (reemplaza J13 de HU-03) |
| G2–G15 página `/productos/<id>` | 🟢 | `tests/web/producto.test.js` (cargando, encabezado, filas, oferta con `<del>`, más barato, empate, fecha en hora del Perú, no actualizado, enlace seguro, un comercio, no encontrado, error, enlace directo, moneda) |
| G16 una sola llamada | 🟢 | `tests/web/producto.test.js` [G16], ahora montando sin `StrictMode` (como el build real) |
| H1–H4 ruta, credencial, plantilla y servidor local | 🟢 | `infra/template.yaml:343` (`Path: /v1/productos/{id}/precios`), `:316` y `:325`; `sam validate`; `tests/unit/hu04/plantilla.test.js` |

## Verificación independiente del LEAD

Se sembró en `comparador_test` un producto con tres comercios (uno inactivo) y se llamó al handler real
(`api/src/handlers/catalogo.js`) con la credencial de la API. Todos los datos sembrados se borraron al terminar.

| Situación | Resultado |
|---|---|
| Comercio A con dos publicaciones del mismo producto (6.00 sin oferta, hace 1 h; y 7.00 con oferta 5.00, hace 30 h) | un solo elemento de A con `precioComparacion` 5, `precioRegular` 7, `precioOferta` 5 y `actualizadoHoy` falso |
| Comercio B con 5.50 hace 23 h | `precioComparacion` 5.5 y `actualizadoHoy` verdadero |
| Comercio inactivo con 1.00 | no aparece (`precios` trae 2 elementos) |
| Orden | A (5) antes que B (5.5) |
| `producto` | `{ id, nombre, marca: "Gloria", tamano: "1 L" }` |
| `id` = `999999999`, `abc`, `1.5`, `99999999999999999999` | **404** `{ "message": "Producto no encontrado." }` |
| `POST` a la misma ruta | **404** `{ "message": "Not Found" }` |

## Propiedad de rutas

Se revisó `git log 1f7b8b8..HEAD --name-status`:

| Commit | Prefijo | Archivos | Resultado |
|---|---|---|---|
| `c78aec8` | `[DEV]` | `.env.example`, `api/**`, `db/migrations/**`, `infra/template.yaml`, `shared/**`, `web/**`, `informes/DEV-HU-04.md` | 🟢 rutas del DEV |
| `823ab4f`, `e30c185` | `[TESTER]` | `tests/**` e `informes/TESTER-HU-04.md` | 🟢 rutas del TESTER |

El DEV no tocó `openapi.yaml` ni `tests/**`; el TESTER no tocó `openapi.yaml` ni las rutas del DEV. Sin hallazgos.

## Devoluciones (vuelta 1, al TESTER, resuelta en `e30c185`)

1. **Formato:** `tests/helpers/esquemaOpenapi.js` no cumplía Prettier y `npm run lint` fallaba. Corregido.
2. **G16:** la prueba montaba la página con `web/src/main.jsx`, que usa `StrictMode`; con el build de desarrollo React ejecuta
   los efectos dos veces a propósito y se veían dos llamadas. El código del DEV limpia bien al desmontar y en producción no se
   duplica. La spec habla del comportamiento real, así que la prueba exigía algo que la spec no dice. Corregida montando la
   página sin `StrictMode` solo para ese caso (`jest.doMock('react', …)`), **conservando todas las aserciones** (una llamada a
   `/precios` y ninguna a `/v1/productos` ni a `/v1/categorias`).
3. **Pregunta 2 del TESTER** (`id` fuera de `bigint`): es un número que no corresponde a ningún producto → 404 «Producto no
   encontrado.». El TESTER agregó la prueba y el LEAD lo comprobó con `99999999999999999999`.

No hubo devolución al DEV.

## Decisiones del DEV que el contrato no fijaba (revisar por el humano)

- **Antigüedad:** con exactamente `HORAS_PRECIO_VIGENTE` horas, `actualizadoHoy` es verdadero (coherente con «más de 24 horas»).
- **`id` de más de 18 dígitos:** responde 404 sin consultar la base (no cabe en un `bigint`).
- **Orden por comercio con empate de precio:** por el nombre normalizado y, con otro empate, por el id del comercio.
- **Insignia «Más barato»:** se destacan todas las filas iguales al mínimo, salvo que haya una sola fila.
- **Clave de cada fila de la web:** el nombre del comercio (la API da un elemento por comercio).

## Observaciones (no son rojos del contrato)

- **TLS a RDS:** sigue sin resolverse (entrega 3 de DEPLOY-01) y también afecta a esta función.
- **`.env` local:** para correr `npm run dev:api` a mano hacen falta `UMBRAL_BUSQUEDA=0.3`, `RESULTADOS_POR_PAGINA=20` y
  `HORAS_PRECIO_VIGENTE=24`. No se agregaron para no afectar las pruebas «sin definir».
- **Orden de los PRs:** el de HU-03 (#9) debe aceptarse antes que el de HU-04, que sale de su rama.

## Reverificación sobre `main` y con datos reales (2026-12-09)

El PR #12 ya está **mergeado en `main`** (`b8444a6`). Se repitió la verificación sobre lo que realmente quedó en `main`,
en un `git clone` limpio fuera de OneDrive, con **Node v22.23.4 / npm 10.9.9** y SAM CLI 1.174.1.

| Comando (clon limpio de `main`) | Resultado |
|---|---|
| `npm ci` | código 0 |
| `npm run lint` | código 0 |
| `npm run test` | 12 suites, **131 pasan y 1 omitida** (F3 de DEPLOY-01) |
| `npm run test:integration` | 22 suites, **381/381** |
| `npm run build` | "Build Succeeded" |
| `sam validate --lint --template-file infra/template.yaml` | "is a valid SAM Template" |
| `npm audit --omit=dev` | 0 vulnerabilidades |

Total: **512 pruebas pasan**, igual que en el veredicto original.

**Contra datos reales.** Se ejecutó `npm run scrape:local` contra las webs reales de Wong, Plaza Vea y Metro (1 petición por
segundo, 3 intentos, `robots.txt`, `User-Agent` `ComparadorPreciosBot/0.1`) en una base aparte (`comparador_real`): 3 comercios
en verde, 0 fallidos y DLQ vacía; 1.412 precios y 955 productos agrupados, 263 de ellos en dos o más comercios. Se llamó a
`GET /v1/productos/{id}/precios` para esos **263 productos** (563 filas de comercio, 148 con oferta) y se comprobó:

| Invariante del contrato | Incumplimientos |
|---|---|
| Un solo elemento por comercio (C1) | 0 |
| Orden por `precioComparacion` y, con empate, por comercio (B4, B5) | 0 |
| `precioComparacion` = oferta si existe, si no el regular; la oferta es menor que el regular (B3) | 0 |
| Exactamente los 7 campos del contrato (B2) | 0 |
| `url` con `http://` o `https://` (B8, G10) | 0 |
| `fechaCaptura` en ISO 8601 UTC (B6) | 0 |
| `actualizadoHoy` verdadero para datos recién capturados (B7) | 0 |
| `id` inexistente, `abc` y `99999999999999999999` | 404 «Producto no encontrado.» |

**Observación nueva (arnés de pruebas).** Las dos pruebas del DoD 14 (`tests/unit/conexionSsl.test.js`) se niegan a correr si
algo ya escucha en `localhost:3000` (por ejemplo un `npm run dev` abierto): el mensaje pide detener ese proceso. No es un
defecto del código; con el arnés en otro puerto (`TEST_API_URL=http://localhost:3199`) pasan todas. Conviene recordarlo al
correr las pruebas con un servidor de desarrollo abierto.

## Definición de «Hecho» (`CLAUDE.md` §12) y CI

| Requisito | Resultado |
|---|---|
| Patrones de resiliencia definidos | Cumple: API de solo lectura con `try/catch` y 503; no hay integración asíncrona, así que no aplican reintentos ni DLQ |
| Sin credenciales ni variables hardcodeadas | Cumple (caso E4 del contrato) |
| Migración no bloqueante auditada | Cumple: índice `CONCURRENTLY`; su `down` solo se revisó |
| Tests y lint en el entorno de CI | **El proyecto no tiene CI** (no hay `.github/workflows` y el PR #12 no ejecutó chequeos). **Decisión del humano (opción A, 2026-12-09): se acepta como evidencia la ejecución en un clon limpio de `main` con Node 22** (sección anterior); crear un workflow de GitHub Actions queda como mejora futura |

Cierre documental hecho el 2026-12-09: ADR-0007 y TECH-DESIGN actualizados (`precioRegular`, `precioOferta`,
`precioComparacion`, objeto `{ producto, precios }` y `HORAS_PRECIO_VIGENTE`). Falta solo reflejar los criterios en
Jira KAN-4 (sin conexión con Jira en la sesión) y la aceptación final del humano.

## NO VERIFICADO (para decisión humana)

1. **La página en un navegador real** (solo jest y jsdom).
2. **Rendimiento (p95 < 1 s) y calidad con datos reales** de las tres webs.
3. **Todo lo que depende de AWS:** la función con la ruta nueva desplegada y la lectura real del parámetro `HORAS_PRECIO_VIGENTE`.
4. **`down` de la migración del índice** (solo revisado).

## Para cerrar

> **Superado:** ver «Aceptación del humano (2026-12-09)» abajo. HU-04 se mergeó con el PR #12, y su aceptación con el PR #18. Pendiente fuera del repo: pasar KAN-4 a Finalizada en Jira.

HU-04 cumple el contrato. Para abrir el PR falta que el humano acepte los NO VERIFICADO y las decisiones del DEV. Al cerrar HU-04
quedan pendientes: actualizar el ADR-0007 (`precioRegular`, `precioOferta`, `precioComparacion` y objeto `{ producto, precios }`)
y el TECH-DESIGN (que dice `precio`), y reflejar los criterios en Jira KAN-4. No se hizo push ni merge.

## Aceptación del humano (2026-12-09)

- **Las 5 decisiones del DEV** quedan aceptadas tal como están en "Decisiones del DEV que el contrato no
  fijaba".
- **Los 4 NO VERIFICADO quedan aceptados.** Antes de aceptarlos, el LEAD verificó el 2026-12-09, en un
  clon limpio de `main` `b8444a6`, lo siguiente:
  - integración **381/381**, con la migración del índice aplicada y el índice válido en
    `comparador_test` y `comparador_dev`;
  - la API corriendo con datos reales de `comparador_dev` y el usuario `comparador_api`, que solo lee:
    precios ordenados por precio para comparar, oferta tomada en cuenta, `actualizadoHoy` falso en
    precios del 25-nov y 404 para un id inexistente.
- **ADR-0007 y TECH-DESIGN** ya están al día en `main` desde el PR #12.
- **Queda abierto, fuera de HU-04, el riesgo de calidad heredado de HU-02.** Con datos reales, la
  comparación muestra grupos que mezclan productos distintos. Por ejemplo, el grupo 612 se llama
  "Torta Tres Leches 10 Porciones" y su precio de S/ 24.90 enlaza a la torta de 6 porciones. Se trata
  en una versión nueva del contrato de HU-02.

## Verificación posterior (2026-12-10, entorno `dev` en AWS)

Evidencia: `informes/VEREDICTO-DEPLOY-DEV-PASO5.md` y `VEREDICTO-DEPLOY-DEV-PASO6.md`. Medición del LEAD:
100 peticiones secuenciales de `GET /v1/productos/575/precios` desde Lima a `us-east-2`, con datos reales.

| NO VERIFICADO | Estado | Evidencia |
|---|---|---|
| 2. Rendimiento p95 < 1 s | 🟢 verificado en dev | Petición (sin conectar): p50 0,146 s, **p95 0,599 s**, p99 0,695 s, 100/100 con 200 |
| 2. Calidad con datos reales | 🟢 verificado | Riesgo heredado de HU-02 medido: **0 mezclas erróneas en 75 grupos con varios comercios** (los precios que se comparan son del mismo producto). Detalle y límites en `informes/VEREDICTO-CALIDAD-AGRUPACION.md` |
| 3. Lo que depende de AWS | 🟢 verificado en dev | La función responde en AWS y lee `HORAS_PRECIO_VIGENTE`: el producto 575 devuelve `actualizadoHoy: true` con su `fechaCaptura` |
| 1. La página en un navegador real | 🟢 verificado | E2E de buscar y comparar contra la API real de dev: 6/6 (TESTER) y 1/1 (LEAD); comprueba el orden de los precios y el más barato destacado |
| 4. `down` de la migración del índice | 🟢 verificado | TESTER, `tests/integration/hu04/migracionIndiceDown.test.js`, 2/2 en `comparador_test` (nunca AWS): `down` quita solo `publicacion_grupo_id_idx` y su fila de `pgmigrations`, sin tocar los datos; `up` lo recrea válido y listo; un segundo `up` no cambia nada. Repetido por el LEAD |

**Nota de método:** el p95 no cuenta el establecimiento de la conexión TCP; ver la nota de HU-03 sobre las
IP de API Gateway que no responden desde esta red.
