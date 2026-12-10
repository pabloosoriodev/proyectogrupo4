# Veredicto — HU-01 Actualizar precios diariamente mediante scraping

**Fecha:** 2026-11-24 · **LEAD** · **Rama:** `feature/hu-01-scraping` (base `main` `5a65842`, HEAD `905c44e`)
**Spec:** `contratos/CONTRATO-HU-01.md` **v6** (aprobado por el humano el 2026-11-24)
**Entregas:**
- TESTER `09aa18c` — `informes/TESTER-HU-01.md`
- DEV `905c44e` — `informes/DEV-HU-01.md`

## Resultado

**🟢 Cumple (vuelta 1).** Todos los casos del contrato v6 están en verde: 34 cubiertos por pruebas
y 3 por revisión (A3, C7, E1). No hubo devoluciones.

Queda NO VERIFICADO lo que depende de AWS desplegado (decisión 13) y de las webs reales (ver
abajo). El Security Pass del mismo día (`SECURITY-REPORT.md`) no encontró nada que incumpla el
contrato; sus hallazgos están en "Observaciones".

## Cómo se verificó

- Todo se ejecutó con **Node 22.23.4 / npm 10.9.9**, la versión del proyecto.
- Build, lint y pruebas unitarias se repitieron en un **clon limpio de la rama, fuera de OneDrive**
  (`git clone` + `npm ci`).
- Las pruebas de integración se ejecutaron en la carpeta del proyecto contra **`comparador_test`**
  (decisión 29). El humano creó esa base y el LEAD le aplicó la migración con confirmación del
  humano.

| Comando | Resultado |
|---|---|
| `npm ci` (clon limpio) | código 0 — 435 paquetes |
| `npm run build` (clon limpio) | código 0 — "Build Succeeded" (SAM) y Vite; `node_modules` sigue con 435; genera `HealthFunction`, `OrquestadorFunction` y `ScraperFunction` |
| `npm run lint` (clon limpio) | código 0 |
| `npm run test` (clon limpio) | código 0 — 4 suites, **22/22** |
| `npm run db:migrate` con `DB_NAME=comparador_test` | código 0 — `1793155625595_base` y `1794977884792_comercio-publicacion`; tablas `comercio`, `publicacion` y `pgmigrations` |
| `npm run test:integration` (proyecto, `comparador_test`) | código 0 — 8 suites, **85/85** (17 del Sprint 0 y 68 de HU-01), 75 s |
| `sam validate --lint` | "is a valid SAM Template" |
| `npm audit --omit=dev` | 0 vulnerabilidades en producción |

## Matriz de trazabilidad (contrato v6 → evidencia)

| Caso | Resultado | Evidencia |
|---|---|---|
| A1 Ejecución completa | 🟢 | `tests/integration/hu01/ejecucionDiaria.test.js` [A1] |
| A2 Un mensaje por comercio activo | 🟢 | `ejecucionDiaria.test.js` [A2] |
| A3 Horario `cron(0 6 * * ? *)` `America/Lima` | 🟢 revisión | `infra/template.yaml:46-53` (parámetros con esos valores por defecto) y `:217-228` (`AWS::Scheduler::Schedule` con `ScheduleExpression` y `ScheduleExpressionTimezone`); no está fijo en el código |
| A4 Ejecución con fallos (código 0) | 🟢 | `ejecucionDiaria.test.js` [A4] |
| B1–B11 Captura de productos | 🟢 | `capturaProductos.test.js` (14 pruebas: B1–B8, B9 ×3, B10, B11; B6 ×2) |
| C1–C6 Fallos, reintentos, DLQ, aislamiento, conservación, todo o nada | 🟢 | `fallosReintentosDlq.test.js` (6 pruebas) |
| C7 Cola, RedrivePolicy, DLQ única de 14 días, sin `browser` | 🟢 revisión | `infra/template.yaml:117-129`: `ScrapingDlq` con retención 1209600, `ScrapingQueue` con `RedrivePolicy` y `maxReceiveCount` parametrizado (inicial 3); `:183-184`: permiso del scraper para enviar a la DLQ. No hay cola ni Lambda `browser` |
| D1, D1b, D1c, D1d `robots.txt` | 🟢 | `scrapingResponsable.test.js` (7 pruebas) |
| D2 Límite de peticiones (incluidos reintentos) | 🟢 | `scrapingResponsable.test.js` [D2], [D2 + decisión 24] |
| D3 User-Agent | 🟢 | `scrapingResponsable.test.js` [D3] |
| E1 Sin valores fijos | 🟢 revisión | Búsqueda en `scraper/src` y `shared/src` de URLs, hosts de comercios, `cron`, `America/Lima`, intentos, límites y credenciales: sin resultados fuera de comentarios. Toda la configuración se lee en `shared/src/config.js:38-88`. Ninguna configuración con URLs reales en el repositorio |
| E2 Falta configuración (incluido `maxResultadosPorBusqueda`) | 🟢 | `configuracionYLogs.test.js` [E2] (12 variantes) |
| E3 Logs JSON con `ejecucionId` y `comercio` | 🟢 | `configuracionYLogs.test.js` [E3] |
| F1–F7 Productos que se leen, sin filtro de categoría, tope de 100 | 🟢 | `productosLeidos.test.js` (11 pruebas: F1–F4, F5 ×2, F6 ×2, F7) |
| Decisiones 1–30 | 🟢 | Reflejadas en los casos anteriores; las de infraestructura (13, 15, 16) en A3/C7 |

## Propiedad de rutas

Se revisó `git log main..HEAD --name-only`.

| Commit | Rol | Archivos | Hallazgo |
|---|---|---|---|
| `bfb1219` | LEAD | `contratos/`, `encargos/`, `CLAUDE.md`, `.agents/skills/`, `skills-lock.json` | — |
| `d5c0045` | LEAD | `contratos/CONTRATO-HU-01.md` | — |
| `09aa18c` | TESTER | solo `tests/**` e `informes/TESTER-HU-01.md` | — |
| `905c44e` | DEV | solo rutas del DEV (`scraper/`, `shared/`, `db/`, `infra/`, `package*.json`, `.env.example`, `informes/DEV-HU-01.md`, …) | — |

`.env` no está en ningún commit, y ningún commit lleva credenciales.

## Devoluciones

Ninguna.

## NO VERIFICADO (decisión del humano)

1. **La parte de AWS desplegada** (Scheduler real, colas, DLQ, permisos IAM y Parameter Store): no
   hay cuenta ni despliegue (decisión 13). Se verificó por revisión de la plantilla y con
   `sam validate --lint`.
2. **Las webs reales.** Las pruebas usan solo webs VTEX falsas (RN-6). El informe del DEV describe
   una verificación manual autorizada por el humano el 2026-11-24, con los tres comercios OK
   (Metro 482, Plaza Vea 459, Wong 481), sin 429 y con la DLQ vacía. **El LEAD no la repitió**,
   para no volver a consultar las webs reales.
3. **Que `ListPrice` sea el precio tachado que muestra cada web:** sigue NO VERIFICADO desde el
   contrato v2. Solo se comparó el JSON.

## Observaciones (no son rojos del contrato)

- **Security Pass (`SECURITY-REPORT.md`):** sin hallazgos críticos ni altos.
  - **SEC-01 (MEDIUM):** la contraseña de la base va como variable de entorno en la plantilla, con
    un solo usuario para la API y el scraper.
  - **SEC-02 (MEDIUM):** la API pública no tiene throttling.
  - Las dos bloquean el **primer despliegue**, no este veredicto.
  - SEC-03 y SEC-04 (LOW) proponen una nueva versión del contrato.
- **`comparador_dev`** tiene 2643 publicaciones de la verificación manual del DEV contra las webs
  reales.
- **`skills-lock.json`** quedó modificado en la carpeta del proyecto por la instalación de
  `security-pass` (cambio del LEAD, fuera de este veredicto).

## Cierre (2026-12-09)

- **Mergeado a `main`** con el PR #3.
- **Los 3 NO VERIFICADO quedan aceptados por el humano** (AWS desplegado, webs reales y `ListPrice`). Lo confirmó el 2026-12-09, en la revisión de veredictos.
- SEC-01 y SEC-02 se trataron en DEPLOY-01: un usuario de base por función y throttling en la API (veredictos `VEREDICTO-DEPLOY-01-E1.md` y `-E2.md`).

## Verificación posterior (2026-12-10, entorno `dev` en AWS)

Evidencia: `informes/VEREDICTO-DEPLOY-DEV-PASO6.md`. Ejecutada por el LEAD con autorización del humano
(orquestador `ejecucionId` `06c32d18-1b15-41ee-954d-9907af1618c1`).

| NO VERIFICADO | Estado | Evidencia |
|---|---|---|
| 1. AWS desplegado (Scheduler, colas, DLQ, IAM, Parameter Store) | 🟢 verificado en dev | Orquestador y scraper corrieron en AWS: cola y DLQ en 0, permisos IAM y lectura de `/comercios` correctos. **El Scheduler disparó solo** el 2026-12-10 a las 11:00:48 UTC (06:00 Lima), sin intervención: `ejecucionId` `a66b1a86-3092-42a1-ba2c-62ebc6c6bb63`, 3 de 3 comercios (Plaza Vea 300, Metro 299, Wong 299 productos), 0 errores, cola y DLQ en 0 (ver «Verificación del Scheduler» abajo). **DLQ verificada en AWS por los dos caminos** (A: el scraper publica el comercio fallido; B: SQS mueve el mensaje tras 3 entregas fallidas; ver «Verificación de la DLQ» abajo). **Limitación:** la concurrencia reservada vale 0 en dev, por la cuota de 10 de la cuenta |
| 2. Webs reales | 🟢 verificado en dev; límite y `robots.txt` 🟢 verificados contra Wong, ⚪ el resto aceptado | Wong 298, Plaza Vea 300 y Metro 288 productos, 0 logs de error, DLQ en 0. El límite de 2 peticiones por segundo y `robots.txt` pasan en local: `scrapingResponsable.test.js` 12/12 (D1, D1b a D1d, D2, D3), corrido por el TESTER y repetido por el LEAD. **Verificado para Wong el 2026-12-10** (TESTER, `tests/manual/medirLimiteWong.js`, una sola corrida real desde una IP local): 11 peticiones, 0 respuestas 429, 403 o 5xx, **máximo 2 por ventana deslizante de 1 s** contando `robots.txt`, `robots.txt` primero y 0 rutas prohibidas; detalle en `informes/VEREDICTO-VERIFICACION-HU01-HU02.md`. **Sigue aceptado por el humano, sin verificar:** la Lambda en AWS (otra IP y el encolado de SQS), Plaza Vea, Metro y la reacción real ante un 429 o 403; se apoya en la evidencia indirecta (12/12 en local y dos corridas reales en AWS con 0 logs de error). Motivo y riesgo en `informes/VEREDICTO-ACEPTACION-NO-VERIFICADOS.md` |
| 3. `ListPrice` = precio tachado de cada web | 🟢 verificado en una muestra de 9 | Ver «Verificación de `ListPrice`» abajo: 9 de 9 productos con oferta coinciden con lo que muestra la web |

### Verificación de `ListPrice` (2026-12-10, navegador real)

El LEAD, con autorización del humano, buscó en la API de dev 35 publicaciones con oferta (Metro 10, Wong 13,
Plaza Vea 12), eligió 3 por comercio y abrió cada página de producto en Chromium (Playwright), una por una
y con 3 s de pausa. Comparó el `precioRegular` y el `precioOferta` guardados con los precios que muestra la web.

| Comercio | Producto | Guardado (regular / oferta) | La web muestra | Coincide |
|---|---|---|---|---|
| Metro | Botella Krea de Leche 1 L (id 320) | 9.99 / 5.90 | «Precio regular» tachado S/ 9.99 y «Precio Online» S/ 5.90 (−41 %) | 🟢 |
| Metro | Arroz Extra Costeño 5 kg (id 399) | 24.90 / 23.90 | precio de lista S/ 24.90 y vigente S/ 23.90 (−4 %) | 🟢 |
| Metro | Arroz Extra Gran Chalán 5 kg (id 416) | 25.10 / 23.90 | precio de lista S/ 25.10 y vigente S/ 23.90 (−5 %) | 🟢 |
| Wong | Botella Krea de Leche 1 L (id 320) | 9.99 / 5.90 | precio de lista S/ 9.99 y vigente S/ 5.90 (−41 %) | 🟢 |
| Wong | Leche Condensada Nestlé 180 g (id 566) | 4.90 / 3.90 | precio de lista S/ 4.90 y vigente S/ 3.90 (−20 %) | 🟢 |
| Wong | Leche Condensada Gloria 393 g (id 299) | 7.10 / 5.90 | precio de lista S/ 7.10 y vigente S/ 5.90 (−17 %) | 🟢 |
| Plaza Vea | Crema de Leche Nestlé 300 g (id 22) | 10.90 / 9.90 | «Precio Regular» tachado S/ 10.90 y «Precio Online» S/ 9.90 (−9 %) | 🟢 |
| Plaza Vea | Leche en Polvo Gloria 800 g (id 65) | 36.50 / 36.20 | «Precio Regular» tachado S/ 36.50 y «Precio Online» S/ 36.20 | 🟢 |
| Plaza Vea | Arroz Extra Bell's 10 kg (id 126) | 34.90 / 34.50 | «Precio Regular» tachado S/ 34.90 y «Precio Online» S/ 34.50 (−1 %) | 🟢 |

**Qué demuestra:** en los tres comercios, `ListPrice` es el precio regular que la web muestra como precio de
lista, y `Price` es el precio vigente. La diferencia con el porcentaje de descuento de la propia web también
cuadra en los casos con porcentaje visible.

**Límites de esta verificación:**
- Es una muestra de 9 de 35 productos con oferta (3 por comercio), no una revisión completa.
- El tachado se comprobó visualmente en capturas de Metro (id 320) y Plaza Vea (id 22). En Wong, y en el resto
  de Metro, se comprobó por el elemento de precio de lista de la plantilla de la web (la misma plantilla VTEX
  que Metro), no por captura.
- Los precios guardados son de la captura del 2026-12-10 a las 07:58 UTC (02:58 hora de Lima); la
  comparación se hizo unas horas después y los 9 seguían coincidiendo.
- Los datos de las webs cambian a diario; esto verifica la interpretación de `ListPrice`, no que cada
  precio futuro sea correcto.

### Verificación del Scheduler (2026-12-10, disparo automático)

El programador `ScrapingSchedule` (`cron(0 6 * * ? *)`, `America/Lima`) se creó el 2026-12-10 a la 01:15
(Lima), antes de las 06:00, así que su primer disparo fue ese mismo día. Revisado por el LEAD en solo lectura
a las ~07:52 (Lima):

| Dato | Resultado |
|---|---|
| Disparo | 2026-12-10 11:00:48 UTC (06:00 Lima), sin invocación manual |
| Orquestador | `ejecucionId` `a66b1a86-3092-42a1-ba2c-62ebc6c6bb63`, `comerciosActivos` 3 de `comerciosConfigurados` 3, 2,3 s |
| Scraper | Plaza Vea 300, Metro 299 y Wong 299 productos, los tres «Comercio actualizado» |
| Errores | 0 logs de error |
| Colas | `ScrapingQueue` y `ScrapingDlq` en 0 |

**Corrección:** los apéndices anteriores decían que el primer disparo sería el 2026-12-11. Era un error del
LEAD: no tuvo en cuenta que el programador se creó antes de las 06:00 del 10.

La DLQ se probó después por los dos caminos (ver abajo).

### Verificación de la DLQ, caminos A y B (2026-12-10, fallos forzados en AWS)

Un mensaje llega a la DLQ por dos caminos. El **A** es el diseño normal: si un comercio falla,
`procesarMensaje` captura el error y el propio scraper publica `{comercio, url, motivo}` en la DLQ y da el
mensaje por resuelto (decisión 15). El **B** es la red de seguridad: si la invocación falla de forma
inesperada, SQS reentrega y, tras `maxReceiveCount` = 3, mueve el mensaje a la DLQ (`RedrivePolicy`).

**Prueba del camino A** (el LEAD, con autorización del humano, 2026-12-10 13:33 UTC): se envió a
`ScrapingQueue` un mensaje de un comercio falso (`slug` `prueba-dlq`, URL `https://no-existe.invalid`, un
dominio reservado que nunca resuelve). **No se tocó ninguna web real ni la base de datos** (la ruta de fallo
no pasa por el repositorio).

| Paso | Resultado |
|---|---|
| Logs del scraper | `Comercio fallido: enviado a la DLQ`, motivo `robots.txt no disponible: Error de red (ENOTFOUND)`; invocación de 2,3 s, sin reentrega |
| Mensaje en `ScrapingDlq` | `{"comercio":"prueba-dlq","url":"https://no-existe.invalid","motivo":"robots.txt no disponible: Error de red (ENOTFOUND): GET https://no-existe.invalid/robots.txt"}`, `ApproximateReceiveCount` 1 |
| Limpieza | El LEAD leyó y borró solo ese mensaje de prueba. `ScrapingQueue` y `ScrapingDlq` quedaron en 0 (comprobado con un `receive` que devolvió 0 mensajes) |

**Qué demuestra:** el scraper desplegado tiene permiso `sqs:SendMessage` sobre la DLQ y su URL bien
configurada (antes solo se había ejercitado en local), y un comercio caído no rompe la ejecución: se
registra y se publica con su motivo.

**Prueba del camino B** (el LEAD, con autorización del humano, enviada el 2026-12-10 a las 13:42:45 UTC):
se envió a `ScrapingQueue` un mensaje con un cuerpo que no es JSON (`prueba-redrive: esto no es JSON valido`),
`MessageId` `0b2ea0f1-6e7a-4848-8330-9cd0b7a8adae`. No se cambió ninguna configuración de la cola.

| Paso | Resultado |
|---|---|
| Configuración (solo lectura) | `ScrapingQueue`: `RedrivePolicy` apunta a `ScrapingDlq` con `maxReceiveCount` 3; `VisibilityTimeout` 1800 s; el mapeo de eventos del scraper tiene `BatchSize` 1 y `ReportBatchItemFailures` |
| Entregas fallidas | 3 invocaciones del scraper con ese `messageId`, a las 13:42:48, 14:12:48 y 14:42:48 UTC (cada 30 min), todas con `SyntaxError` y «Mensaje devuelto a la cola» |
| Traslado a la DLQ | A las 15:13:40 UTC, **90 minutos** después del envío (la 4.ª recepción de SQS supera `maxReceiveCount` y lo mueve; no hubo una 4.ª invocación de la Lambda) |
| Mensaje en `ScrapingDlq` | Mismo `MessageId` y mismo cuerpo; `DeadLetterQueueSourceArn` = `ScrapingQueue`; `ApproximateReceiveCount` 4 |
| Limpieza | El LEAD leyó y borró solo ese mensaje. `ScrapingQueue` y `ScrapingDlq` quedaron en 0 (un `receive` de comprobación devolvió 0 mensajes) |

**Qué demuestra:** el `RedrivePolicy` real de la cola funciona. Un mensaje que el scraper no puede procesar de
forma inesperada se reintenta con pausas de 30 min y, tras 3 intentos, no se pierde: acaba en la DLQ.

**Nota operativa:** un mensaje así tarda ~90 min en llegar a la DLQ por la visibilidad de 1800 s. Mientras
tanto no bloquea a otros mensajes (el scraper procesa de uno en uno y el resto de la cola sigue fluyendo).

**Con esto el NO VERIFICADO #1 de HU-01 queda cerrado en dev.** Sigue abierta, de HU-01, la comprobación del
límite de 2 peticiones por segundo y `robots.txt` contra las webs reales y desde la Lambda (#2).
