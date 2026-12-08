# Informe TESTER — HU-04 Comparar precios de un producto entre comercios

**Contrato:** `contratos/CONTRATO-HU-04.md` **v2** (Aprobado) y `openapi.yaml` 0.3.0 · **Rama:** `feature/hu-04-comparacion` ·
**Fecha:** 2026-12-09

Pruebas de caja negra sobre `GET /v1/productos/{id}/precios` (API local con `npm run dev:api` y datos que el TESTER
inserta en `comparador_test`), la página `/productos/<id>` (jest + jsdom, con una API falsa), el índice (por consulta
al catálogo) y la plantilla (por lectura del YAML). No se llama a AWS ni a la API real desde la web. No se abrieron
rutas del DEV.

**Entorno:** Node **v24.21.0** / npm 11.19.0 (el proyecto exige 22.23.4). SAM CLI 1.174.1 está en
`C:\Program Files\Amazon\AWSSAMCLI\bin`; con él en el `PATH` corren `sam validate` (H3, HU-03 K4 y DEPLOY-01 D9).
La base es el contenedor local (`DB_PORT=55432`), con la migración del DEV ya aplicada cuando corrí.

## Resumen de estado

| Qué | Resultado |
|---|---|
| Pruebas nuevas de HU-04 | 67: API 37 (`precios`), web 25 (`producto`), plantilla 5 |
| Corrida completa (`unit`, `web`, `integration`) con SAM CLI | **34 suites, 512 pruebas: 511 pasan, 1 falla (G16)** |
| Sin SAM CLI en el `PATH` | 3 `NO EJECUTADAS` (H3, K4 de HU-03 y D9 de DEPLOY-01) |
| Por revisión | D2, E4, F2 |

## Cómo se ejecutan

```
npm run test                                                          # plantilla (H, E3)
npm run test:integration -- --testPathPatterns "hu04"                 # API (A–E, F1, H4)
npm run test -- --selectProjects web --testPathPatterns "producto|buscar"   # página (G)
```

Cada prueba arranca la API con su propia configuración (incluida `HORAS_PRECIO_VIGENTE`, base de pruebas y usuario de
solo lectura): nada sale del `.env` del usuario. Las pruebas que necesitan las tablas nuevas cortan con
`NO EJECUTADA: …` si la migración no está aplicada.

Archivos nuevos (rutas del TESTER): `tests/fixtures/hu04/contratoHu04.js`, `tests/integration/hu04/precios.test.js`,
`tests/web/producto.test.js`, `tests/unit/hu04/plantilla.test.js`.
Cambios en ayudantes y pruebas existentes:

- `tests/web/buscar.test.js`: la prueba J13 de HU-03 ("`Comparar precios` sin acción") **se reemplaza por G1**: cada
  tarjeta tiene un enlace a `/productos/<id>` y ya no hay botón.
- `tests/helpers/paginaBuscar.js`: la API falsa responde `GET /v1/productos/{id}/precios` y `tarjetas()` reconoce enlaces.
- `tests/helpers/baseHu03.js`: `sembrar` acepta `url` y `fecha` por publicación. `tests/helpers/apiHu03.js` y
  `apiLocal.js` entregan `HORAS_PRECIO_VIGENTE` (valor inicial 24; la API la exige al arrancar).
- `tests/helpers/esquemaOpenapi.js`: el `$id` del validador era un URN inválido para rutas con `{id}`.
- `tests/unit/hu03/plantilla.test.js` (H4): ahora admite que la función de catálogo lea también el parámetro de horas.

## Caso del contrato → prueba

| Caso | Archivo · prueba | Estado |
|---|---|---|
| A1–A5 | `precios` · `[A]`: id inexistente, `abc` y `1.5`, producto sin precios activos, sin autenticación, `POST` | pasa |
| B1–B10 | `precios` · `[B]`: un elemento por comercio con el nombre, campos exactos, precio para comparar, orden, empate por comercio, fecha ISO UTC, `actualizadoHoy`, url, datos del producto (4 variantes), comercio inactivo | pasa |
| C1–C4 | `precios` · `[C]`: dos publicaciones del mismo comercio, oferta contra regular, empate por fecha y por menor id, las dos filas siguen | pasa |
| D1 | `precios` · `[HU-04 D1]`: base que rechaza y base que no responde → 503 dentro del tiempo | pasa |
| D3, D4, D5 | `precios` · CORS, esquemas de `openapi.yaml` (200, 404 y 503; el validador rechaza un campo de más), scraping fallando con la fecha original | pasa |
| E1 | `precios` · `[E1]`: con `HORAS_PRECIO_VIGENTE` 1, 24 y 48 cambia `actualizadoHoy` (25 h → `false`, `false`, `true`; 30 min → `true`) | pasa |
| E2 | `precios` · `[E2]`: sin definir, vacía, no número, no entera, 0 y negativa → la API no arranca y un log `error` nombra la variable | pasa |
| E3 | `unit/hu04/plantilla` · la función lee `/comparador/${Entorno}/HORAS_PRECIO_VIGENTE` y ninguna otra función | pasa |
| F1 | `precios` · `[F1]`: índice válido sobre `publicacion (grupo_id)` | pasa |
| F3 | Corrida completa de las pruebas de HU-01 a HU-03 y DEPLOY-01 | pasa |
| G1 | `web/buscar` · `[G1, J13]`: enlaces a `/productos/<id>`, sin botón | pasa |
| G2–G15 | `web/producto` · cargando, título con marca y tamaño y enlace de vuelta, una fila por comercio en orden, `<del>`, sin oferta, más barato (y empate), fecha en `America/Lima` (también cerca de medianoche), no actualizado hoy, enlace seguro (`javascript:`, `ftp:`, relativa y vacía no se muestran), un solo comercio, 404, error (500 y sin conexión), enlace directo, moneda | pasa |
| G16 | `web/producto` · `[G16]`: una sola llamada a `/precios` y ninguna a `/v1/productos` ni `/v1/categorias` | **FALLA**: ver abajo |
| H1, H2 | `unit/hu04/plantilla` · ruta en la misma HTTP API atendida por la función del catálogo; credencial `/db/api` sin acceso a la del scraper | pasa |
| H3 | `unit/hu04/plantilla` · `sam validate --lint` | pasa con SAM CLI; sin él, `NO EJECUTADA` |
| H4 | `precios` · `[H4]`: las cuatro rutas responden 200 | pasa |

## Hallazgo: G16 (dos llamadas a `/precios`)

Al cargar `/productos/130` la página llama **dos veces** a `GET /v1/productos/130/precios` (la prueba ve dos peticiones
idénticas); no llama a `/v1/productos` ni a `/v1/categorias`. Puede ser el efecto doble de React en desarrollo
(`StrictMode`), que jsdom ejecuta con el build de desarrollo, o una doble carga real; con lo que puedo ver desde fuera no
lo distingo. La prueba exige lo que dice el contrato (una sola llamada) y queda en rojo; no la aflojé.

## Por revisión (no hay prueba automática)

| Caso | Revisión sugerida |
|---|---|
| D2 | Que la función solo ejecute `SELECT` (el usuario `comparador_api` ya lo impone: DEPLOY-01 A1) |
| E4 | Que `api/`, `shared/` y `web/` no tengan escritas cantidades de horas ni URL |
| F2 | Que el índice se cree con `CONCURRENTLY` y que el `down` quite solo el índice (la prueba F1 solo ve que existe y es válido) |

## NO VERIFICADO

- **Calidad con datos reales y rendimiento (p95 < 1 s):** las pruebas usan datos de prueba y una base pequeña.
- **Node 22.23.4:** las pruebas corrieron con Node 24.
- **Zona horaria del navegador:** G8 se prueba con fechas cerca de la medianoche UTC. Esta máquina está en hora del Perú; las dos pruebas de G8 también pasan con `TZ=UTC`, así que la página usa `America/Lima` y no la zona del sistema (comprobado solo con jsdom).
- **TLS a RDS:** sigue sin resolverse (entrega 3 de DEPLOY-01).

## Preguntas al LEAD (el contrato no lo dice; no se decidió)

1. **G16:** ¿la cuenta de llamadas se verifica con el build de desarrollo (con `StrictMode` aparecen dos) o debe ser una
   sola también ahí? Si el DEV confirma que es solo `StrictMode`, la prueba tendría que cambiar a contar llamadas con
   efectos limpiados, y eso es una decisión del contrato.
2. **`id` fuera de rango** (por ejemplo `/v1/productos/99999999999999999999/precios`): el contrato dice 404 para "no es un
   número" e inexistente; no dice si un entero que no cabe en `bigint` también es 404. No se probó.
