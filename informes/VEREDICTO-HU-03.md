# Veredicto — HU-03 Buscar productos

**Fecha:** 2026-12-08 · **LEAD** · **Rama:** `feature/hu-03-busqueda` (incluye HU-02 y DEPLOY-01 entregas 1 y 2, merge `6e2fbda`)
**Spec:** `contratos/CONTRATO-HU-03.md` **v3.1** (aprobado por el humano el 2026-12-08; la v3.1 recoge las aclaraciones de abajo) y `openapi.yaml` **0.2.0**
**Entregas:**
- DEV `0603a99` — `informes/DEV-HU-03.md`
- TESTER `a0e73ce` — `informes/TESTER-HU-03.md`

## Resultado

**🟢 Cumple (vuelta 1).** Todos los casos de las secciones A a K están en verde, por prueba o por
revisión. No hubo devoluciones. Las aclaraciones del contrato y las decisiones del DEV **fueron aceptadas por el humano el 2026-12-08** (contrato v3.1,
decisión 16). Lo que depende de AWS y de una web abierta en navegador queda NO VERIFICADO y fue aceptado por el humano.

## Cómo se verificó

Todo con **Node v22.23.4 / npm 10.9.9** (antepuesto solo a los comandos del LEAD) y **SAM CLI 1.174.1**,
en la carpeta del proyecto, contra `comparador_test` (contenedor local `postgres:16`, `pg_trgm` y `unaccent`).

| Comando | Resultado |
|---|---|
| `npm run lint` | código 0 |
| `npm run test` | código 0 — 10 suites, **101 pasan y 1 omitida** (F3 de DEPLOY-01, solo corre con un Node fuera de `engines`) |
| `npm run test:integration` | código 0 — 21 suites, **343/343** |
| `sam validate --lint --template-file infra/template.yaml` | "is a valid SAM Template" |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| Verificación I7 del LEAD (base descartable `comparador_i7`, ya borrada) | ver "Verificación de I7" |

Total: **444 pruebas pasan** (101 unitarias y 343 de integración). El TESTER informa 443 y 2 NO EJECUTADAS
(K4 y D9, por falta de `sam`); con `sam` en el `PATH` esas dos sí corren.

## Matriz de trazabilidad (contrato v3 → evidencia)

| Casos | Resultado | Evidencia |
|---|---|---|
| A1–A8 validación de la entrada | 🟢 | `tests/integration/hu03/busqueda.test.js` |
| B1–B10 coincidencias (nombre, tildes, parcial, signos, marca, categoría, tolerancia, vacío, especiales, sin autenticación) | 🟢 | `busqueda.test.js` |
| C1–C5 filtros | 🟢 | `busqueda.test.js` |
| D1–D10 datos de cada resultado y `marcas` | 🟢 | `busqueda.test.js` (precio para comparar, un precio por comercio, inactivos, tamaño, marca, `marcas` sin acortarse al filtrar por marca) |
| E1–E5 orden y paginación | 🟢 | `busqueda.test.js` |
| F1–F4 `GET /v1/categorias` | 🟢 | `tests/integration/hu03/categorias.test.js` |
| G1 base caída (503) | 🟢 | `disponibilidad.test.js` |
| G2–G6 solo lectura, CORS, otro método, contrato, scrapers fallando | 🟢 | `disponibilidad.test.js`, `busqueda.test.js` y `categorias.test.js`; las respuestas 200, 400 y 503 validan contra `openapi.yaml` con `tests/helpers/esquemaOpenapi.js` |
| H1–H5 configuración | 🟢 | `configuracionHu03.test.js` |
| I1–I4, I8, I9 migración y esquema | 🟢 | `esquemaYAgrupacion.test.js`; `db/migrations/1796800000000_categoria-busqueda.js` |
| I5, I6 categoría y marca al agrupar | 🟢 | `esquemaYAgrupacion.test.js` |
| I7 grupos existentes | 🟢 | Verificación del LEAD con datos reales (ver abajo) |
| J1–J14 web `/buscar` | 🟢 | `tests/web/buscar.test.js` (jest + jsdom, `fetch` falso); reemplaza `maquetadoBuscar.test.js` |
| K1–K3 rutas, credencial y concurrencia | 🟢 | `tests/unit/hu03/plantilla.test.js` |
| K4 plantilla válida | 🟢 | `sam validate --lint`: "is a valid SAM Template" |
| K5 servidor local | 🟢 | `tests/integration/hu03/` levanta `api/src/devServer.js` y consulta las tres rutas |

## Verificación de I7 (LEAD)

Se creó una base descartable `comparador_i7` en el contenedor local, se aplicaron solo las tres migraciones
de HU-02, se sembraron grupos con publicaciones y luego se aplicó la de HU-03. Resultado:

| Caso sembrado | Resultado |
|---|---|
| Grupo con dos publicaciones (la más antigua con `/Lácteos/Leches/` y marca `Gloria`) | `categoria_id` con la categoría de la publicación más antigua; `marca_display` = `Gloria` |
| Otro grupo con `/lacteos/Yogures/` (otras mayúsculas y tildes) | **Reutiliza la misma categoría** (una sola fila para los dos) |
| Grupo sin `categoria_origen` | `categoria_id` nulo, `marca_display` = `Costeño` |
| Grupo sin marca de la web, con `/Despensa/` | `categoria_id` = `Despensa`, `marca_display` nulo |
| Clave foránea `producto_grupo_categoria_id_fkey` | existe y `convalidated = true` |
| Índices | `categoria_nombre_normalizado_key`, `producto_grupo_claves_idx`, `producto_grupo_nombre_trgm_idx`, `producto_grupo_resto_trgm_idx` |
| Segunda pasada de `up` | 0 migraciones nuevas (idempotente) |

La base descartable se borró.

## Propiedad de rutas

Se revisó `git log 6e2fbda..HEAD --name-status`:

| Commit | Prefijo | Archivos | Resultado |
|---|---|---|---|
| `0603a99` | `[DEV]` | `.env.example`, `api/**`, `db/migrations/**`, `infra/**`, `scraper/src/agrupacion/agrupar.js` (I5 e I6), `shared/**`, `web/**`, `informes/DEV-HU-03.md` | 🟢 rutas del DEV |
| `a0e73ce` | `[TESTER]` | `tests/**` (incluye borrar `tests/web/maquetadoBuscar.test.js`) e `informes/TESTER-HU-03.md` | 🟢 rutas del TESTER |

El DEV no tocó `openapi.yaml` ni `tests/**`; el TESTER no tocó `openapi.yaml` ni las rutas del DEV. Sin hallazgos.

## Preguntas del TESTER y decisiones del DEV (el contrato no las fijaba)

| # | Tema | Respuesta propuesta por el LEAD | Estado |
|---|---|---|---|
| 1 | **B9** `q=%25_%27` (solo signos, 3 caracteres) | **200** con `productos` vacío, `total` 0 y `marcas` `[]`: el término es válido (más de 2 caracteres), pero normalizado queda vacío y no coincide con nada. El DEV ya lo implementó así y la prueba lo acepta | Aceptada (humano, 2026-12-08) |
| 2 | **I7** prueba sobre datos existentes | Verificada por el LEAD con una base descartable (ver arriba); no hace falta una prueba automática | Resuelta |
| 3 | `page=` vacío | **400**, igual que `abc`. `marca=` o `categoria=` vacíos o en blanco **no** filtran | Aceptada (humano, 2026-12-08) |
| 4 | Similitud | `similarity(nombre normalizado, término normalizado)` de `pg_trgm`, con `>=` el umbral | Aceptada (humano, 2026-12-08) |
| 5 | Marca inferida del diccionario de HU-02 | `marca_display` nulo y `marca: null`; el grupo sí responde a la búsqueda y al filtro por marca y no sale en `marcas` | Aceptada (humano, 2026-12-08) |
| 6 | Orden de categorías | Por `nombre_normalizado` y luego `id` | Aceptada (humano, 2026-12-08) |
| 7 | Web | Al pulsar `Buscar` con otro término se reinicia la marca y se conserva la categoría; `Anterior` y `Siguiente` conservan término y filtros | Aceptada (humano, 2026-12-08) |

Registradas en la **v3.1** del contrato (decisión 16).

## Observaciones (no son rojos del contrato)

- **Nombre de categoría en la migración (I7):** cuando dos grupos existentes escriben el primer nivel de forma distinta
  (`Lácteos` y `lacteos`), la categoría única queda con el texto que se ordena primero (`lacteos`), no con el del grupo más
  antiguo. En datos reales (el texto de VTEX es uniforme) casi no ocurre; en la ruta en vivo (I5) gana el primero que se crea.
- **Categoría con espacios alrededor de las barras** (`  / Conservas / Pescado /  `): la migración la deja sin categoría
  (el primer nivel recortado queda vacío). VTEX no los devuelve así; se anota por completitud.
- **TLS a RDS:** sigue sin resolverse y también afecta a `ProductosFunction` (entrega 3 de DEPLOY-01).
- **`.env` local:** para correr `npm run dev:api` a mano hacen falta `UMBRAL_BUSQUEDA=0.3` y `RESULTADOS_POR_PAGINA=20`. No se
  agregaron al `.env` para no afectar las pruebas «sin definir».
- **Migración:** aplicada solo en `comparador_test`; `comparador_dev` no la tiene.

## NO VERIFICADO (aceptado por el humano el 2026-12-08)

1. **La web en un navegador real** (solo con jest y jsdom).
2. **Rendimiento (p95 < 1 s) y calidad con datos reales** de las tres webs.
3. **Todo lo que depende de AWS:** `ProductosFunction` desplegada, lectura real de Parameter Store y concurrencia reservada
   funcionando (la plantilla se verificó por lectura y con `sam validate`).
4. **Conexiones de la aplicación:** 24 de unas 80 de `db.t4g.micro` es una estimación sin medir.

## Para cerrar

HU-03 cumple el contrato y el humano aceptó las aclaraciones y los NO VERIFICADO. Las ramas están encadenadas: primero el PR
de HU-02 (#6), luego DEPLOY-01 y por último HU-03. Nunca se hace merge ni push a `main`.

## Verificación posterior (2026-12-10, entorno `dev` en AWS)

Evidencia: `informes/VEREDICTO-DEPLOY-DEV-PASO5.md` y `VEREDICTO-DEPLOY-DEV-PASO6.md`. Medición del LEAD:
100 peticiones secuenciales de `GET /v1/productos?q=leche` desde Lima a `us-east-2`, con 886 productos reales.

| NO VERIFICADO | Estado | Evidencia |
|---|---|---|
| 2. Rendimiento p95 < 1 s | 🟢 verificado en dev | Petición (sin conectar): p50 0,176 s, **p95 0,392 s**, p99 0,684 s. `ProductosFunction` en AWS: p50 28 ms, p95 150 ms, máximo 2,1 s (arranque en frío con conexión a la base) |
| 2. Calidad con datos reales | 🟢 verificado | Medido por el LEAD sobre 683 grupos de dev: **0 mezclas erróneas en 75 grupos con varios comercios**; el recall con Plaza Vea pasó de ~33–47 % a ~72–98 % tras cargar el diccionario de envases (`variantes.presentacion`) y reagrupar. Detalle y límites en `informes/VEREDICTO-CALIDAD-AGRUPACION.md` |
| 3. Lo que depende de AWS | 🟢 verificado | `ProductosFunction` desplegada; lee `UMBRAL_BUSQUEDA` y `RESULTADOS_POR_PAGINA` (`porPagina` = 20). **Concurrencia reservada verificada el 2026-12-10** tras `deploy:dev` (PR #38; changeset revisado y ejecutado con autorización del humano; el stack quedó `UPDATE_COMPLETE`): `get-function-concurrency` devuelve 10 / 10 / 3 / 1 y la cuenta queda con 976 de 1000 ejecuciones sin reservar. **La reserva se aplica de verdad:** bajo una ráfaga de 20 usuarios sin pausa, `ProductosFunction` llegó a **10 ejecuciones concurrentes** (su tope) y tuvo 194 *throttles* (503), sin un solo error de Lambda. Con tráfico realista (8 usuarios, 579 peticiones) todas respondieron 200, con p95 de 163 ms. Ver «Hallazgo (2026-12-10, tras desplegar las reservas)» abajo |
| 1. La web en un navegador real | 🟢 verificado | E2E (Playwright, Chromium) de buscar y comparar contra la API real de dev: 6/6 corridas del TESTER y 1/1 repetida por el LEAD. Comprueba forma y orden (`S/ x.xx`, de menor a mayor, el más barato destacado), no importes ni nombres. No mide la calidad de los grupos |
| 4. 24 de ~80 conexiones | 🟢 verificado | DEV (`informes/DEV-VERIFICACION-CONEXIONES.md`): `max_connections` = **79** (3 reservadas). Con 20 peticiones concurrentes el pico fue de **10 conexiones de la aplicación**: 1 por instancia de Lambda, igual al tope de la cuota de cuenta (10). Margen: 66 a 68. **Verificado el 2026-12-10** (`informes/DEV-VERIFICACION-24-CONEXIONES.md`): la base acepta **30 conexiones simultáneas** de `comparador_api` sin rechazar ninguna; pico de 33 sobre 76 utilizables (30 de la prueba, 1 de muestreo y 2 de la API), con 43 libres, y la API respondió 200 durante la prueba. Las 24 estimadas (10 + 10 + 3 + 1) caben con unas 52 libres. Prueba la capacidad de la base, no que las Lambdas lleguen a 24 instancias; ese tope lo fija la reserva (ver #3) |

**Hallazgo (cuota de Lambda):** `aws lambda get-account-settings` confirma `ConcurrentExecutions` = 10. Con 20 peticiones concurrentes, 4 de 92 respondieron **503** y CloudWatch registró 37 *throttles* de `ProductosFunction` en 15 minutos. Las cuatro funciones comparten esas 10 ejecuciones. Es un riesgo de disponibilidad (la API y el scraper compiten; en una demo con varias personas a la vez puede devolver 503) y de `prod`, que tiene la misma cuota. Se resuelve pidiendo un aumento en Service Quotas.

**Actualización (2026-12-10):** AWS aprobó el aumento. `get-account-settings` devuelve ahora `ConcurrentExecutions` = 1000. `dev` volvió a las reservas 10 / 10 / 3 / 1 (PR #38) y se verificaron la concurrencia reservada y las 24 conexiones; ver `DEPLOY-PLAN.md`.

**Hallazgo (2026-12-10, tras desplegar las reservas):** el tope de 10 de `ProductosFunction` hace que una
ráfaga de más de 10 peticiones simultáneas reciba 503 (la reserva está para proteger las conexiones a la base).
Con 20 usuarios sin pausa hubo 7.195 peticiones: 1.011 respondieron 200, 5.979 un 429 (el límite de la API,
20 por segundo y ráfaga de 40, que es lo que protege el despliegue) y 205 un 503 (194 *throttles* de la Lambda de
productos). La web pide categorías y productos a la vez (el E2E registró 3 peticiones por pantalla), así que
unos 4 usuarios abriendo la pantalla en el mismo instante ya pueden superar las 10 ejecuciones. La base tiene
margen para más: se probaron 30 conexiones simultáneas con 43 libres, de modo que subir la reserva de
Productos hasta ~30 (30 + 10 + 3 + 1 = 44 de 76) no pondría en riesgo la base. Es una decisión del humano y del
arquitecto: los valores 10 / 10 / 3 / 1 se fijaron el 2026-11-26 pensando en una cuota de 10.

**Decisión del humano (2026-12-10):** subir la reserva de `ProductosFunction` a 30 **en `dev`**. El DEV prepara el
cambio en `infra/samconfig.toml` (sección `[dev]`, sin desplegar aún) y el despliegue seguirá su propio changeset
con autorización. **`prod` no se toca ahora:** es infraestructura de producción y su reserva se decidirá más
adelante, junto con sus gates.

**Nota de método:** el p95 no cuenta el establecimiento de la conexión TCP. En esta máquina, ~10 % de las
conexiones esperan 10 s porque dos de las IP que devuelve el DNS de API Gateway (`13.184.66.130` y
`18.188.204.168`) no responden desde esta red. Es un problema de la red local, no del despliegue (las
Lambdas no registraron ningún timeout). Contando la conexión, el p95 total es ~10,6 s en esta máquina.
