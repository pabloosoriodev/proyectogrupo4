# TESTER — Verificación de HU-01 #2 y HU-02 #2

**Fecha:** 2026-12-10 · **Rama:** `chore/verificacion-hu01-hu02-tester` · **Encargo:** LEAD (`lead`)
**Node:** 22.23.4 · **Base:** `comparador_test` local (contenedor `comparador-pg-test`, puerto 55432)

> **Nota de método.** El playbook del TESTER dice no leer el código del DEV. Esta vez el encargo pidió
> expresamente leer cómo se comporta cada lado cuando el bloqueo está ocupado, así que leí
> `scraper/src/agrupacion/agrupar.js`, `reagrupar.js` y `scraper/src/repositorio.js`. Las pruebas llaman
> a esos módulos como los llaman el scraper y `db/reagrupar.js`; la clave del bloqueo (`7300201`) está
> copiada de `agrupar.js` solo para ocuparlo desde fuera. El contrato (RG6, RG7) **no dice** qué pasa si
> corren a la vez: lo que sigue es observación, no verificación contra una regla escrita.

## Resumen

| Tarea | Punto | Resultado |
|---|---|---|
| A | HU-02 #2 — reagrupar y scraper a la vez | **HALLAZGO** (1 caso rojo determinista: grupos duplicados). Sin cuelgues, sin deadlock, sin datos huérfanos. |
| B | HU-01 #2 — límite de 2 peticiones/s y `robots.txt` contra Wong real | **VERIFICADO** para Wong desde una IP local (una corrida de 11 peticiones). No cubre la Lambda ni otras tiendas. |

## Tarea A — reagrupar y `guardarPublicaciones` a la vez (HU-02 #2)

**Archivo:** `tests/integration/hu02/reagruparConcurrente.test.js` (7 pruebas).
**Comando:**
`npx jest tests/integration/hu02/reagruparConcurrente.test.js --runInBand --testTimeout=120000 --selectProjects integration`
**Duración:** ~21 s. **Resultado:** 6 pasan, **1 falla** (el hallazgo).

Guardia: la suite exige host local (`localhost`, `127.0.0.1`, `::1`) y base `comparador_test`, y si no
es así lanza error antes de abrir ninguna conexión (prueba `[sanidad]`). Nunca AWS.

### Cómo se comporta cada lado cuando el bloqueo está ocupado (leído del código)

- Los dos llaman a `tomarBloqueo`: un bucle de `pg_try_advisory_xact_lock(7300201)` que, si no lo
  consigue, **espera 50 ms y reintenta, sin tope de intentos ni de tiempo**. No espera dentro de la base
  (no entra en la cola de bloqueos de PostgreSQL), así que el detector de deadlocks de PostgreSQL no lo ve.
- `guardarPublicaciones`: `BEGIN` → UPSERT de las publicaciones del comercio → **recién entonces** toma el
  bloqueo → agrupa → `COMMIT`. Mientras espera, tiene la transacción abierta con el UPSERT sin confirmar.
- `reagrupar`: **lee todas las publicaciones y simula la agrupación sin ningún bloqueo**; después, por cada
  comercio y para el borrado de grupos vacíos, abre una transacción corta que toma el bloqueo al empezar.

### Resultados por caso

| # | Caso | Prueba | Resultado |
|---|---|---|---|
| 1 | Un tercero ocupa el bloqueo 2 s y se suelta con `COMMIT` | `[1, 3] ambos esperan sin error…` | ✅ Los dos esperan sin error (0 sesiones esperando en `Lock`, 0 bloqueos advisory sin conceder), no escriben nada visible (reparto igual, filas de metro sin confirmar) y al soltarlo terminan los dos en ~2,1 s (`scraper` 2063 ms, `reagrupar` 2130 ms). Sin grupos huérfanos ni vacíos. |
| 2 | El que tiene el bloqueo muere (conexión cortada sin `COMMIT`) | `[1] si quien tiene el bloqueo muere…` | ✅ Los dos terminan igual. |
| 3 | El bloqueo no se suelta nunca | `[1, 3] si el bloqueo no se suelta nunca…` | ✅ (documenta el comportamiento) A los 6 s **ninguno terminó ni falló con un error propio**: siguen esperando. No hay tope ni mensaje. La única salida es que el dueño termine. |
| 4 | Bloqueo ocupado + el scraper ya tiene las filas de metro tomadas por su UPSERT, y `reagrupar` mueve esas mismas filas; 10 rondas, alternando quién llega primero y con desfase al azar al soltar | `[1] con el bloqueo ocupado, el scraper (filas de metro…` | ✅ 0 cuelgues en 10 rondas. Ganó el scraper en unas rondas y `reagrupar` en otras (en la corrida registrada `reagrupar` terminó primero en las rondas 6, 7 y 9); en todas `reagrupar` movió 2 publicaciones. No se observó la espera cruzada (fila tomada por el scraper ↔ bloqueo tomado por `reagrupar`) que temía, pero **no identifiqué por qué no ocurre**: no lo doy por descartado. |
| 5 | 8 rondas con arranque simultáneo y desfase al azar (0–80 ms), metro ya guardado | `[1, 2, 3] 8 rondas…` | ✅ Ninguna se cuelga (cada lado tardó 12–114 ms), todas equivalentes a ejecutar uno tras otro y sin duplicados. **Límite:** con tan pocos datos la ventana de superposición es muy corta. |
| 6 | **El scraper confirma justo después de que `reagrupar` leyó las publicaciones y antes de que aplique nada** (intercalado determinista: se envuelve `pool.query` de `reagrupar` y, tras su `SELECT` de publicaciones, se corre una corrida completa del scraper) | `[2] reagrupar lee, el scraper confirma…` | ❌ **FALLA.** Ambos terminan con código 0 y sin error, no hay publicaciones sin grupo ni grupos vacíos, **pero quedan grupos duplicados** y el reparto no equivale a ningún orden secuencial. |

### El caso rojo (caso 6), exacto

Partida: wong y plaza-vea guardados con la regla v5; las dos tortas y las dos latas Origens juntas en un
grupo "de la v4" (`sembrarGruposV4`); metro **sin** publicaciones. Intercalado: `reagrupar` lee las
publicaciones (sin metro) → el scraper guarda 4 productos de metro y confirma → `reagrupar` aplica su
simulación.

Resultado final (reparto por `tienda|producto`), frente a los dos órdenes secuenciales:

- `metro|Torta Tres Leches 10 Porciones` queda **sola**, y `plaza-vea|Torta Tres Leches 10 Porciones` queda
  en **otro grupo**; secuencialmente (cualquier orden) están **juntas**.
- Igual con `Origens … Filete de Atún Lata 85 g`: metro por un lado, plaza-vea por otro; secuencialmente, juntas.
- Consulta de duplicados: 2 pares de `producto_grupo` con las mismas claves duras y el mismo resto
  (`cuisine co / torta tres leches 10 porciones` y `origens / comida para gatos filete de atun / 85 g /
  presentacion=lata`), 2 grupos cada uno. Efecto para el usuario: el mismo producto aparecería en dos
  grupos y no se compararían sus precios.

Causa (por lectura del código, no la corrijo): `reagrupar` simula sobre la foto que leyó sin bloqueo; el
bloqueo solo serializa la **aplicación**, no la **lectura**. Las publicaciones que el scraper confirma
después de esa foto no entran en la simulación de `reagrupar`, que además reasigna los `id` de grupo.
Con la base real (miles de filas) esa ventana dura segundos, no milisegundos. Una segunda ejecución de
`db:reagrupar` debería unificarlos (RG5, idempotente); **no lo probé**.

**Esto es una brecha del contrato, no un incumplimiento de una regla escrita:** RG6 y RG7 no cubren la
ejecución simultánea y la mitigación vigente (no correrlo mientras scrapea) es justo la que evita este
caso. Decisión para el LEAD/humano: (a) mantener la recomendación operativa, o (b) abrir un cambio al
contrato (p. ej. que `reagrupar` tome el bloqueo antes de leer, o que reintente tras detectar
publicaciones nuevas). La prueba del caso 6 queda **roja a propósito** hasta que se decida; no la aflojé.

### Pruebas que fallan y no son de este trabajo

Al correr por error toda la suite de integración (ver "Incidencias") fallaron también, en esta máquina:
`reagrupar.test.js` → `[RG6] sin bloqueos…` y `arnesReagrupar.test.js` → dos casos. Las tres miran
`pid`/`client_port` en `pg_stat_activity` (`bloqueosDeLaSesion`) y reciben `pid: null`. No toco ninguno de
sus archivos; es probable que se deba a que el puerto de cliente que ve PostgreSQL dentro de Docker Desktop
no es el del proxy local. Sin verificar en `main`: lo dejo anotado.

### Límites de la Tarea A

- Solo `comparador_test` local con pocas filas; la superposición real con miles de filas no se midió.
- El orden de quién gana el bloqueo (sondeo cada 50 ms) no es controlable: los casos aleatorios son
  evidencia, no demostración. El caso 6 es determinista porque fuerza el intercalado.
- No se probó la corrida desde la Lambda ni en `comparador_dev`.

## Tarea B — límite de peticiones y `robots.txt` contra Wong real (HU-01 #2)

**Script:** `tests/manual/medirLimiteWong.js` (fuera de Jest y de CI: el `testMatch` de `jest.config.js`
solo recoge `tests/{unit,web,integration}/**/*.test.js`; se dejó una nota en el script y en `jest.config.js`).
**Comando (una sola vez):** `CONFIRMO_UNA_CORRIDA_WONG=si node tests/manual/medirLimiteWong.js`
Antes se validó sin red con `--simular` y `--simular-429` (este último se detiene en la primera señal de bloqueo).

**Método:** llama a `procesarMensaje` con repositorio stub (sin base de datos), DLQ stub, logger y un
`fetchImpl` que envuelve `fetch` y registra `{ms relativo, url, estado}`. Config: Wong, `https://www.wong.pe`,
tipo `json`, 2 peticiones/s, búsquedas `leche, arroz, azucar, atun, aceite`, 100 resultados,
`User-Agent: ComparadorPreciosBot/0.1`. **Medidas de seguridad del propio script:** una sola corrida real
(marca en la carpeta temporal), solo el host de Wong, solo `robots.txt` y las 5 búsquedas, máximo 12
peticiones, `SCRAPING_MAX_INTENTOS = 1` (sin reintentos) y parada inmediata ante 429, 403 o 5xx. No se
guardó ninguna respuesta de la web.

### Resultado (corrida real, 2026-12-10)

| Medida | Resultado |
|---|---|
| Peticiones | **11** (robots.txt + 5 búsquedas × 2 páginas) |
| Estados HTTP | `200` ×1 (robots.txt), `206` ×10 (búsquedas) |
| 429, 403 o 5xx | **0** (no hubo que detenerse) |
| Máximo en cualquier ventana deslizante de 1000 ms (contando robots.txt) | **2** (límite 2) ✅ |
| Separación mínima entre peticiones | 441,9 ms |
| Duración total | 8,4 s |
| `robots.txt` pedido primero | ✅ (t = 0 ms) |
| `robots.txt` real | grupo `*` (no hay grupo propio del bot), 14 reglas |
| Rutas pedidas prohibidas por el `robots.txt` para ese User-Agent | **0 de 10** (evaluadas con un intérprete RFC 9309 escrito en el script, sin usar el del scraper; ninguna regla coincide con las rutas de búsqueda) |
| Resultado del scraper | `ok`, 485 productos leídos, DLQ vacía, 0 avisos o errores en sus logs |

Tiempos (ms desde la primera petición): robots 0 · leche 442,9 / 1058,3 · arroz 1500,2 / 2112,5 ·
azúcar (`azucar`) 2557,4 / 3177,3 · atún (`atun`) 3656,8 / 4999,2 · aceite 6430,5 / 8388,7.

Los `206 Partial Content` son la respuesta normal de VTEX a una búsqueda paginada con `_from/_to`; no son
una señal de bloqueo.

### Límites de la Tarea B

- Una sola corrida, **un solo comercio (Wong)**, y desde una IP local. **No cubre** Plaza Vea ni Metro, ni
  la Lambda en AWS (otra IP, y el encolado de SQS), ni el comportamiento real ante un 429 o 403 (nunca
  aparecieron; la parada se probó solo con la simulación).
- Los tiempos son los de **salida** de las peticiones en el cliente (cuando se invoca `fetch`); en el
  servidor pueden llegar con otro espaciado por la latencia. El scraper ya añade 50 ms de holgura a la
  ventana. La separación observada (≥ 441,9 ms y ≤ 2 por ventana de 1 s) deja margen.
- Se corrió con `maxIntentos = 1` por la regla de parar ante un bloqueo; en producción es 3. Los reintentos
  pasan por el mismo límite, pero esa ruta no se midió contra la web real.
- Esto es una foto de un día: no sustituye vigilar `429` y `403` en los logs de la Lambda.

## Incidencias

- Docker Desktop estaba apagado: lo arranqué y levanté solo `comparador-pg-test` (no toqué otros contenedores).
- Una de mis primeras corridas pasó la ruta del archivo después de `--selectProjects integration` y Jest
  la tomó como nombre de proyecto: ejecutó **toda** la suite de integración contra `comparador_test` local
  (la base de pruebas, nunca AWS). Es la misma base y las mismas suites que corre el equipo; no dejó datos
  (cada suite limpia lo suyo). Para evitarlo uso `--selectProjects integration` al final o con `=`.
- La ejecución en segundo plano se perdió (aviso del LEAD); la relancé en primer plano con
  `--runInBand --testTimeout=120000` y tope de 290 s: la suite termina en ~21 s y no se cuelga.

## Archivos (solo rutas del TESTER)

- `tests/integration/hu02/reagruparConcurrente.test.js` (nuevo)
- `tests/manual/medirLimiteWong.js` (nuevo)
- `jest.config.js` (solo una nota en el comentario de cabecera)
- `informes/TESTER-VERIFICACION-HU01-HU02.md` (este)

`npx eslint` y `npx prettier --check` limpios sobre los tres archivos de código.

## NO VERIFICADO

- Que la espera cruzada fila ↔ bloqueo no pueda ocurrir (no se observó en 10 rondas; no se explicó).
- Que una segunda ejecución de `db:reagrupar` unifique los grupos duplicados del caso 6.
- Lo de la Lambda, otras tiendas y 429/403 reales de la Tarea B (ver límites).
