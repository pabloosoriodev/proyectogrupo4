# TESTER — Verificación posterior de los NO VERIFICADO (PR #33)

Fecha: 2026-12-10 · Rama: `chore/verificacion-hus-tester` (desde `main`) · Node v22.23.4

Solo se tocó `tests/**` y este informe. No se cambió código de `api`, `scraper`, `shared`, `web`,
`infra` ni `db`. Ningún secreto en pantalla ni en commits.

| # | Tarea | Resultado | Cierra |
|---|---|---|---|
| 1 | E2E buscar + comparar contra la API real de dev | 🟢 6/6 corridas en verde | HU-03 #1, HU-04 #1 |
| 2 | `down` de la migración del índice en `comparador_test` | 🟢 2/2 | HU-04 #4 |
| 3 | Modo Docker del arnés de DEPLOY-02 | 🟢 28/28, clúster intacto | HU-02 #3 |
| 4 | Límite de peticiones y `robots.txt` del scraper | 🟢 ya cubierto por pruebas de contrato: 12/12 | HU-01 #2 (parte local) |

No hubo ningún rojo.

## 1. E2E contra la API real de dev

- **Web:** Vite ya corría en `http://localhost:5173` (PID 57544, de este proyecto) con
  `VITE_API_URL=https://ulszexn7hl.execute-api.us-east-2.amazonaws.com`. No lo reinicié.
- **Evidencia de que pega a dev:** un script con Playwright que abre `/buscar?q=leche condensada` y
  lista las peticiones a `execute-api` registró `GET …/v1/categorias` (x2) y `GET …/v1/productos?…`,
  todas a ese host.
- **Navegador:** `npx playwright install chromium` (Chromium 1255).
- **Cambio en `tests/e2e/playwright.config.js`:** plazos configurables por entorno, con los valores
  anteriores como defecto: `E2E_TIMEOUT_MS` (30000), `E2E_EXPECT_TIMEOUT_MS` (5000) y `E2E_RETRIES` (0).
  La prueba (`comparar-precios.spec.js`) no se tocó.
- **Comandos:**
  - Con plazos altos: `E2E_TIMEOUT_MS=90000 E2E_EXPECT_TIMEOUT_MS=30000 npx playwright test --config tests/e2e/playwright.config.js`
  - Con los plazos por defecto: `npx playwright test --config tests/e2e/playwright.config.js`

| Corrida | Plazos | Resultado | Duración |
|---|---|---|---|
| 1 | altos | ✅ passed | 9.9 s |
| 2–5 | altos | ✅ passed | 1.2–1.8 s |
| 6 | por defecto (5 s) | ✅ passed | 1.3 s |

- **Red vs. fallo real:** la corrida 1 tardó 9.9 s, que coincide con la espera de ~10 s de las dos
  IP de API Gateway que no responden desde esta red. La prueba no falló por eso porque los plazos eran
  altos. En las otras 5, incluida la de plazos por defecto, no se vio esa espera. Ningún rojo, así que
  no hizo falta separar un fallo de red de uno real. Si en otra corrida los plazos por defecto fallaran
  por esa espera, habría que reportarlo como fallo de red y no del producto.
- **Qué comprueba y qué no:** forma y orden (`S/ x.xx` por fila, de menor a mayor, el más barato
  destacado), no importes ni nombres, porque los datos de dev son reales. Solo hace dos GET.
- **No cubre:** que los productos y precios de dev sean correctos. El riesgo de calidad de grupos de
  HU-02 sigue abierto y esta prueba no lo mide.
- Los artefactos (`tests/e2e/test-results`, `playwright-report`) están en `.gitignore`.

## 2. `down` de la migración del índice (HU-04)

- **Prueba nueva:** `tests/integration/hu04/migracionIndiceDown.test.js`. Antes de tocar nada exige
  host local y base `comparador_test`; si no, falla sin migrar.
- Corre `node db/migrate.js` (el mismo de `npm run db:migrate`) y un `down` de una migración con
  `node-pg-migrate` en un proceso hijo (es solo ESM y Jest no lo carga).
- **Comando:** `npx jest --selectProjects integration --runInBand tests/integration/hu04/migracionIndiceDown.test.js`
- **Resultado:** 2/2.
  1. Estado inicial: índice `publicacion_grupo_id_idx` válido y listo; la última migración es
     `1796900000000_publicacion-grupo-idx`.
  2. `down` baja exactamente esa migración: el índice desaparece, se quita solo su fila de
     `pgmigrations`, el conteo de `publicacion` queda igual y `grupo_id` sigue existiendo.
  3. `up` otra vez: índice válido y listo, `pgmigrations` como al inicio, mismos datos.
  4. Un segundo `up` no cambia nada (idempotente).
- **Estado final comprobado con `psql`:** índice `indisvalid = t`, `indisready = t`, 5 migraciones.
  `afterAll` vuelve a subir por si algo se corta a medias.
- **Nunca AWS:** `.env` apunta a `localhost:55432` / `comparador_test`, y la guardia lo exige.
- **Nota:** la primera corrida sin `--runInBand` pasó de 3 minutos sin terminar y sin ninguna conexión
  abierta a la base (comprobado en `pg_stat_activity`); no era un bloqueo de `CONCURRENTLY`. La maté y
  la repetí con `--runInBand` (1 s, y otra vez después con el mismo resultado). **No logré aislar la causa**, así que
  lo dejo anotado: puede ser una rareza de Jest al arrancar en esta máquina, pero no lo verifiqué.

## 3. Modo Docker del arnés de DEPLOY-02

- **Comando:** `DEPLOY02_PSQL= npx jest --selectProjects integration --runInBand --verbose --testPathPatterns deploy02`
  (`DEPLOY02_PSQL` vacío = camino Docker: `docker exec -i comparador-pg-test psql …`).
- **Resultado:** 3 suites, **28/28**, 37 s. Mismo número que el arnés nativo con `psql` de HU-02-V5.
- **Clúster antes y después** (consulta de roles y bases con `postgres`): idéntico.
  Roles `comparador_api, comparador_app, comparador_scraper, postgres`; bases `comparador_demo,
  comparador_dev, comparador_real, comparador_test, postgres, template0, template1`. No quedaron roles
  ni bases `deploy02_*` ni `comparador_deploy02_*`.
- **Contraseñas restauradas desde `.env`:** `tests/integration/hu04/precios.test.js` (38/38) corrió
  después, con el usuario de solo lectura de la API, y pasó.
- El Docker de esta máquina es el contenedor `comparador-pg-test` (Up, puerto 55432).

## 4. Límite de peticiones y `robots.txt` del scraper (HU-01 #2)

**Ya hay prueba de contrato que lo cubre (CONTRATO-HU-01 D1, D1b–D1d y D2); la ejecuté en vez de
duplicarla.** Va contra un servidor VTEX falso local (`tests/helpers/servidorVtexFalso.js`), no contra
las webs reales.

- **Comando:** `npx jest --selectProjects integration --runInBand tests/integration/hu01/scrapingResponsable.test.js`
- **Resultado:** 12/12.

| Caso | Qué comprueba | Resultado |
|---|---|---|
| D1 | `robots.txt` prohíbe el endpoint de búsqueda para `*`: el scraper nunca lo pide | ✅ |
| D1 + D1b | el grupo del token del User-Agent prohíbe `/api/`: nunca se pide, aunque `*` lo permita | ✅ |
| D1b | con grupo para el token, se usa ese y no `*` | ✅ |
| D1b | `/robots.txt` una vez por comercio y ejecución, antes de la primera búsqueda | ✅ |
| D1c | `robots.txt` 404 y 403: sin reglas, el comercio sigue | ✅ (2) |
| D1d | `robots.txt` 500, 503 o sin respuesta: todo prohibido, falla sin pedir búsquedas | ✅ (3) |
| **D2** | `limitePeticionesPorSegundo = 2`, 5 términos: ≤ 2 peticiones en cualquier ventana de 1 s, **contando `robots.txt`** | ✅ (2.7 s) |
| **D2 + decisión 24** | con la búsqueda respondiendo 500: `robots.txt` + 3 intentos = 4 peticiones y ≤ 2 por ventana | ✅ |
| D3 | todas las peticiones llevan `SCRAPING_USER_AGENT` | ✅ |

- **Cómo mide D2:** `maximoEnUnaVentana` recorre los instantes de llegada al servidor y, desde cada
  petición, cuenta cuántas caen en `[t, t + 1000 ms)`. Es una ventana deslizante, no por segundo
  calendario.
- **Alcance:** esto prueba el código del scraper contra un servidor local. **No** prueba el
  comportamiento contra las webs reales ni desde la Lambda en AWS (ahí también cuenta el
  encolado de SQS). Ese resto de HU-01 #2 sigue abierto.

## Cambios que se commitean

- `tests/e2e/playwright.config.js`: plazos y reintentos por variable de entorno (tarea 1).
- `tests/integration/hu04/migracionIndiceDown.test.js`: prueba nueva (tarea 2).
- `informes/TESTER-VERIFICACION-POSTERIOR.md`: este informe.

`npx eslint` y `prettier` pasan sobre los dos archivos de código. No corrí el `npm run test:integration`
completo: solo las suites citadas arriba.
