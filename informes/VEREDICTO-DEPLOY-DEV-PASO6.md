# VEREDICTO — Orden de `dev`, paso 6 (orquestador y scraping real)

**Fecha:** 2026-12-10 · **Rama:** `chore/dev-orquestador` · **Documento:** `DEPLOY-PLAN.md` ("Orden de acciones en `dev`")
**Ejecutó:** LEAD, con autorización del humano · DEV y TESTER: no intervinieron · **Veredicto: 🟢 VERDE**

## Definition of Done

| Punto | Resultado | Evidencia |
|---|---|---|
| Orquestador invocado a mano una vez | 🟢 | `aws lambda invoke`: 200, sin `FunctionError`; `ejecucionId` `06c32d18-1b15-41ee-954d-9907af1618c1`, `comerciosActivos` = 3 |
| Los 3 comercios procesados | 🟢 | Logs del scraper: Plaza Vea 300 productos (293 grupos), Metro 288 (268), Wong 298 (128); los tres "Comercio actualizado" |
| Cola y DLQ vacías | 🟢 | `sqs get-queue-attributes`: `ScrapingQueue` 0/0, `ScrapingDlq` 0/0 |
| Sin errores | 🟢 | `filter-log-events` con `level":"error"` en los últimos 15 min: 0 eventos |
| La API ve los datos | 🟢 | `GET /v1/productos?q=leche` → 200, `total` 221, 20 por página, 72 marcas |
| Precios de un producto real | 🟢 | `GET /v1/productos/575/precios` → 200 con `precioRegular`, `url`, `fechaCaptura` y `actualizadoHoy: true` |
| Categorías | 🟢 | `GET /v1/categorias` → 200 con la lista |
| Secretos | 🟢 | Ninguno en logs ni salidas mostradas |

## Qué cierra

- Escritura de `comparador_scraper` y lectura de `/comparador/dev/comercios` y `UMBRAL_SIMILITUD`
  (`NO VERIFICADO` de los pasos 4 y 5).
- `precios` con un producto real (`NO VERIFICADO` del paso 5).
- Las 3 webs respondieron y el límite de 2 peticiones por segundo se respetó sin fallos; los 3 scrapers
  terminaron en 9 a 13 s.

## NO VERIFICADO

- Que el scraping respete `robots.txt` y el límite de 2 peticiones por segundo: no hubo errores, pero
  el LEAD no midió las peticiones. Lo cubren las pruebas de HU-01.
- Que `pgmigrations` sea inaccesible para API y scraper (cerrado por `db/setup-aws.sql`; no se probó).
- Calidad de la agrupación entre comercios: sin diccionarios (`marcas`, `terminosGenericos`,
  `variantes`), 128 a 293 grupos por comercio; no se midió cuántos productos se agruparon entre
  tiendas.

## Para tener en cuenta

- El Scheduler está `ENABLED` (`cron(0 6 * * ? *)`, `America/Lima`): el scraping corre solo cada día
  (el primer disparo automático fue el 2026-12-10 a las 06:00 Lima; ver `VEREDICTO-HU-01.md`). En dev el scraper escribe a RDS; el costo del RDS sigue corriendo.
- Un producto muestra `marca` "Wong" (el comercio, no la marca real): sin diccionario de marcas el
  scraper usa lo que entrega la web. Es el efecto esperado de dejar `marcas` vacío.
- Sin cambios de código, infraestructura ni base de datos. Rutas: solo `DEPLOY-PLAN.md` e
  `informes/VEREDICTO-*` (rutas del LEAD).
