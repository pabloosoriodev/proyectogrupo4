# Informe TESTER — HU-03 Buscar productos

**Contrato:** `contratos/CONTRATO-HU-03.md` **v3** (Aprobado) y `openapi.yaml` 0.2.0 · **Rama:** `feature/hu-03-busqueda` ·
**Fecha:** 2026-12-08

Pruebas de caja negra sobre `GET /v1/productos` y `GET /v1/categorias` (API local con `npm run dev:api` y datos
que el TESTER inserta en `comparador_test`), la página `/buscar` (jest + jsdom, con una API falsa), la migración
(por consulta al catálogo) y la plantilla (por lectura del YAML). No se llama a AWS ni a la API real desde la web.
No se abrieron rutas del DEV.

**Entorno:** Node **v24.21.0** / npm 11.19.0 (el proyecto exige 22.23.4). `sam` no está en el `PATH` de esta
máquina. Base: contenedor local (`DB_PORT=55432`), con la migración de HU-03 ya aplicada cuando corrí.

## Resumen de estado

| Qué | Resultado |
|---|---|
| Pruebas nuevas de HU-03 | 117 en 7 suites (API 87, web 21, plantilla 9) |
| Corrida completa (`unit`, `web` e `integration`) | **31 suites, 445 pruebas: 443 pasan, 2 `NO EJECUTADAS`** (K4 de HU-03 y D9 de DEPLOY-01: sin `sam`) |
| NO EJECUTADA | **K4** `sam validate --lint`: SAM CLI no está en el `PATH` de esta máquina |
| Por revisión | G2, H5, I7, I9 (ver abajo) |

Las pruebas que necesitan las tablas y columnas nuevas cortan con `NO EJECUTADA: …` si la migración no está aplicada
(sin crear nada). La primera corrida, antes de que el DEV entregara, dio 0 de 58 pruebas de la API (todas
`NO EJECUTADAS`) y falló la web y la plantilla; no se interpretó como hallazgo.

## Cómo se ejecutan

```
npm run test                                                       # plantilla (K, H4)
npm run test:integration -- --testPathPatterns "hu03"              # API, esquema y agrupación
npm run test -- --selectProjects web --testPathPatterns buscar     # página /buscar (jsdom)
```

Requisitos: `comparador_test` con la migración de HU-03 y los usuarios de DEPLOY-01 (`DB_API_*`, `DB_SCRAPER_*`).
Cada prueba arranca la API con su propia configuración (`UMBRAL_BUSQUEDA`, `RESULTADOS_POR_PAGINA`, base de
pruebas, usuario de solo lectura); no depende del `.env` del usuario.

Archivos nuevos (rutas del TESTER): `tests/fixtures/hu03/contratoHu03.js`, `tests/helpers/{apiHu03,baseHu03,
esquemaOpenapi,paginaBuscar,politicasSam}.js`, `tests/integration/hu03/*.test.js`, `tests/unit/hu03/plantilla.test.js`,
`tests/web/buscar.test.js`.
Cambios en ayudantes y pruebas existentes:

- `tests/web/maquetadoBuscar.test.js` **se elimina** (DoD 18 a 20 del Sprint 0 dejan de ser ciertas; las reemplaza J).
- `tests/helpers/apiLocal.js`: `iniciarApi` acepta `quitar` y entrega `UMBRAL_BUSQUEDA=0.3` y `RESULTADOS_POR_PAGINA=20`
  por defecto, porque la API ahora los exige al arrancar (H3); sin esto fallaban las pruebas de salud, de SSL y de DEPLOY-01 A4.
- `tests/integration/hu02/esquema.test.js`: se quitan las dos aserciones de HU-02 I1 que decían que no existen `categoria`
  ni `categoria_id` (la decisión 14 de HU-02 las difería a HU-03; ahora las cubre `esquemaYAgrupacion` I1 e I2).

## Caso del contrato → prueba

| Caso | Archivo · prueba | Estado |
|---|---|---|
| A1–A3, A6 | `busqueda` · `[A]`: sin `q`, vacío, solo espacios, un carácter y más de 100 → 400 con el mensaje exacto y el esquema de `openapi.yaml`; 100 caracteres válidos | pasa |
| A4, A5, A8 | `busqueda` · dos caracteres → 200; `%20leche%20` = `leche`; sin `page` → página 1 | pasa |
| A7 | `busqueda` · `page` = `0`, `-1`, `abc`, `1.5` → 400 con el mensaje de `page` | pasa |
| B1–B6, B8–B10 | `busqueda` · `[B]` | pasa |
| B7 | `configuracionHu03` · `[B7, H1]`: similitud de `aroz` con `Arroz` = 0.571 (calculada con `pg_trgm` real; `similarity` y `word_similarity` dan lo mismo); con umbral 0.3 y bajo (0.541) el grupo aparece, con umbral alto (0.601) no | pasa |
| C1–C5 | `busqueda` · `[C]`; D10 se prueba con los filtros | pasa |
| D1–D9 | `busqueda` · `[D]`: campos exactos, precio para comparar (5.5), tres comercios, un precio por comercio, comercio inactivo, precio antiguo, 10 formatos de tamaño, marca, sin publicaciones | pasa |
| D10 | `busqueda` · `[D10]` (dos pruebas): `marcas` de todas las coincidencias, sin filtro `marca`, en orden alfabético, `[]` sin coincidencias | pasa |
| E1–E5 | `busqueda` · `[E]`: orden (contiene primero, luego similitud, menor precio, menor id), 20 por página, página 2, total con filtros, página 99 | pasa |
| F1–F4 | `categorias` · `[F]`: lista ordenada con `id` en texto, solo categorías con publicaciones activas, vacía, sin autenticación | pasa |
| G1 | `disponibilidad` · `[G1]`: base que rechaza y base que no responde → 503 en las dos rutas dentro de `DB_CONNECT_TIMEOUT_MS` + 1 s | pasa |
| G3, G4, G5 | `busqueda` y `categorias`: CORS, `POST` → 404, esquemas de `openapi.yaml` (y que el validador rechaza un campo de más) | pasa |
| G6 | `disponibilidad` · `[G6]`: con el scraping fallando por completo la API devuelve lo mismo | pasa |
| H1, H2 | `configuracionHu03` · umbral por variable (B7); `RESULTADOS_POR_PAGINA = 5` → `porPagina` 5 | pasa |
| H3 | `configuracionHu03` · `[H3]`: 11 casos (sin definir, vacía, no número, fuera de rango, 0, negativa, no entera): la API no arranca y un log `error` nombra la variable | pasa |
| H4 | `unit/hu03/plantilla` · `[H4]`: la función lee solo `UMBRAL_BUSQUEDA`, `RESULTADOS_POR_PAGINA` y su credencial; las funciones de scraping no | pasa |
| I1–I4 | `esquemaYAgrupacion` · tabla `categoria` con `nombre_normalizado` único, `categoria_id` con clave foránea validada, `marca_display`, `unaccent`, índice GIN de trigramas | pasa |
| I5, I6 | `esquemaYAgrupacion` · con `scrape:local` y webs falsas: categoría = primer nivel, sin duplicar, sin `categoria_origen` → nulo, `marca_display` | pasa |
| I8 | Corrida completa de las pruebas de HU-02 (y HU-01, DEPLOY-01) | pasa |
| J1–J14 | `web/buscar` · estado inicial, categorías, búsqueda con `Buscando…` y Enter, aviso de término corto, 12 resultados con sus tarjetas, uno, sin resultados, filtros, marcas, paginación, error (500 y sin conexión), URL, `Comparar precios` sin acción, moneda | pasa |
| K1–K3 | `unit/hu03/plantilla` · rutas en la misma HTTP API, misma función, credencial `/db/api` sin acceso a la del scraper, `ProductosReservedConcurrency` (10; 0 = sin reserva) | pasa |
| K4 | `unit/hu03/plantilla` · `sam validate --lint` | **NO EJECUTADA** (sin `sam`) |
| K5 | Cubierto por todas las pruebas: `npm run dev:api` sirve las tres rutas | pasa |

## Por revisión (no hay prueba automática)

| Caso | Revisión sugerida |
|---|---|
| G2 | Que las funciones solo ejecuten `SELECT` (el usuario `comparador_api` ya lo impone: DEPLOY-01 A1) |
| H5 | Que `api/` y `shared/` no tengan escritos el umbral, el tamaño de página ni URLs |
| I7 | Que la migración complete `categoria_id` y `marca_display` de los grupos existentes con la publicación de menor `id`. No se puede probar sin volver a ejecutar la migración (no se hizo); se sugiere correrla sobre una copia con grupos de HU-02 |
| I9 | Que ninguna sentencia de la migración bloquee `publicacion` ni `producto_grupo`, que los índices usen `CONCURRENTLY` y que el `down` no borre `comercio`, `publicacion` ni `producto_grupo` |
| K4 | `sam validate --lint --template-file infra/template.yaml` donde esté SAM CLI |

## NO VERIFICADO

- **Calidad con datos reales y rendimiento (p95 < 1 s):** las pruebas usan datos de prueba y una base pequeña.
- **Node 22.23.4:** las pruebas corrieron con Node 24.
- **`sam validate` (K4)** y la plantilla en AWS.
- **Ruido conocido (HU-01, decisión 20):** la búsqueda "leche" trae productos que no son leche; no se probó.

## Supuestos sobre el contrato (para revisar si algo falla)

- **B9.** `q=%_'` se normaliza a vacío; la prueba exige 200, el esquema de `openapi.yaml` y que **no** traiga todos los
  grupos (no actúa como comodín). El contrato no dice cuántos resultados debe dar.
- **J8.** Los filtros viajan con el **nombre** de la categoría o la marca (`categoria=Lácteos`), como dice `openapi.yaml`.
- **J12.** En la URL, `page` puede faltar en la página 1 o valer `1`.
- **J3.** Enter se prueba con la tecla y, si el navegador enviaría el formulario, con su envío (jsdom no lo simula).
- **I5.** "Sin `categoria_origen`" se prueba con un producto de la web falsa con `categories: []`.

## Preguntas al LEAD (el contrato no lo dice; no se decidió)

1. **B9:** ¿qué debe devolver `q=%25_%27`? Hoy el contrato solo pide "200, sin error".
2. **I7:** ¿se quiere una prueba de la migración sobre datos existentes? Habría que ejecutarla otra vez en una base
   aparte; no la ejecuté sin autorización.
