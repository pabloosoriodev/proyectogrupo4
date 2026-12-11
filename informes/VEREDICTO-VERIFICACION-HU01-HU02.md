# VEREDICTO — Verificación de HU-01 #2 y HU-02 #2 (los dos `NO VERIFICADO` que quedaban)

**Fecha:** 2026-12-10 · **Rama:** `chore/verificacion-hu01-hu02` · **Encargo:** LEAD → TESTER
**Entrega:** TESTER `692a0b6` (`informes/TESTER-VERIFICACION-HU01-HU02.md`) · DEV: no intervino
**Veredicto: 🟡 PARCIAL.** HU-01 #2 verificado para Wong. HU-02 #2 **probado, y la prueba falla**: es un hallazgo
abierto, no una verificación.

## Resumen

| Tarea | Punto | Resultado |
|---|---|---|
| A | HU-02 #2 — `reagrupar` y el scraper a la vez | 🔴 **Hallazgo.** 6 de 7 casos pasan; **1 falla** (grupos duplicados). Sin cuelgues ni deadlock |
| B | HU-01 #2 — límite de 2 peticiones por segundo y `robots.txt` contra la web real | 🟢 **Verificado para Wong** desde una IP local. No cubre la Lambda, Plaza Vea, Metro ni un 429 real |

## Tarea A — HU-02 #2: `reagrupar` y `guardarPublicaciones` a la vez

**Prueba:** `tests/integration/hu02/reagruparConcurrente.test.js` (7 casos), solo sobre `comparador_test` local; la
suite exige host local y esa base, y se niega a correr si no (caso `[sanidad]`). Nunca AWS.

**Reproducido por el LEAD:**
`npx jest tests/integration/hu02/reagruparConcurrente.test.js --runInBand --testTimeout=120000 --selectProjects integration`
→ **6 pasan, 1 falla, 21 s**. La base quedó sin sesiones ni bloqueos al terminar.

### Qué pasa en cada caso

| # | Caso | Resultado |
|---|---|---|
| 1 | Un tercero ocupa el bloqueo 2 s y lo suelta | ✅ Los dos esperan sin error y terminan al soltarlo (~2,1 s) |
| 2 | Quien tiene el bloqueo muere (conexión cortada sin `COMMIT`) | ✅ Los dos terminan igual |
| 3 | El bloqueo no se suelta nunca | ✅ (documenta el comportamiento) A los 6 s ninguno terminó ni falló con un error propio: **esperan sin tope ni mensaje**; la única salida es que el dueño termine |
| 4 | Bloqueo ocupado y el scraper ya tiene filas de metro tomadas; `reagrupar` mueve esas filas; 10 rondas | ✅ 0 cuelgues |
| 5 | 8 rondas con arranque simultáneo y desfase al azar | ✅ Equivalentes a ejecutarlos uno tras otro, sin duplicados. Con tan pocos datos la ventana de superposición es muy corta |
| 6 | **El scraper confirma justo después de que `reagrupar` leyó las publicaciones y antes de que aplique** (intercalado determinista) | 🔴 **FALLA** |

### El caso rojo (caso 6)

- **Intercalado:** `reagrupar` lee todas las publicaciones (sin metro) → el scraper guarda 4 productos de metro y
  confirma → `reagrupar` aplica su simulación.
- **Resultado:** `metro|Torta Tres Leches 10 Porciones` queda **sola** y `plaza-vea|Torta Tres Leches 10 Porciones`
  queda en **otro grupo**, cuando ejecutados uno tras otro (en cualquier orden) quedan **juntas**. Pasa igual con
  `Origens … Filete de Atún Lata 85 g`. La consulta de duplicados devuelve 2 pares de `producto_grupo` con las mismas
  claves duras y el mismo resto (`cuisine co / torta tres leches 10 porciones` y `origens / comida para gatos filete de
  atun / 85 g / presentacion=lata`), 2 grupos cada uno.
- **Efecto para el usuario:** el mismo producto aparece en dos grupos y no se comparan sus precios.

### Causa, verificada en el código por el LEAD

`scraper/src/agrupacion/reagrupar.js`:
- La función `reagrupar()` lee **todas** las publicaciones con `pool.query(SELECT_PUBLICACIONES)` (línea 308), **sin
  transacción y sin bloqueo**, y simula la agrupación sobre esa foto.
- El bloqueo (`tomarBloqueo`, `pg_try_advisory_xact_lock`) solo se toma después, en `enTransaccion` (líneas 229–230),
  al **aplicar** cada comercio y al borrar grupos vacíos.

Así, el bloqueo serializa la **aplicación**, no la **lectura**. Las publicaciones que el scraper confirma después de
esa foto no entran en la simulación, y además `reagrupar` reasigna los `id` de grupo.

**Esto corrige una afirmación anterior del LEAD.** El veredicto de HU-02 v5 y el registro de aceptación decían que
`db:reagrupar` «se serializa con el mismo bloqueo de aplicación». Es cierto solo de la aplicación, no de la lectura.

### Lo que el contrato dice y lo que no

RG6 y RG7 no cubren la ejecución simultánea: es una **brecha del contrato**, no el incumplimiento de una regla
escrita. La mitigación vigente es operativa: no ejecutar `db:reagrupar` mientras el scraper trabaja (el programador
corre a las 06:00 Lima). El DEV la siguió el 2026-12-10 (cola en 0 y sin invocaciones del scraper en la hora previa).

### Decisión del humano pendiente

| Opción | Qué implica |
|---|---|
| **A** | Mantener la mitigación operativa y documentar la limitación; la prueba del caso 6 se marca como fallo conocido (`test.failing`, disponible en Jest 30) para no dejar la suite roja, y avisa el día que se arregle |
| **B** | Corregirlo: cambio de contrato y de código (p. ej. que `reagrupar` tome el bloqueo antes de leer, o que reintente al detectar publicaciones nuevas). Mientras dure la simulación bloquearía al scraper |

**Mientras no se decida, la prueba del caso 6 queda roja a propósito.** Si este PR se fusiona tal cual, `npm run
test:integration` falla en ese caso hasta que se decida (marcarlo como fallo conocido o corregir el código).

### Lo que no se probó

- Que una segunda ejecución de `db:reagrupar` unifique los grupos duplicados (RG5, idempotente).
- Que la espera cruzada fila ↔ bloqueo no pueda ocurrir (no se observó en 10 rondas; no se explicó).
- Con miles de filas (la base real) la ventana de superposición dura segundos; solo se probó con pocas filas, y
  desde `comparador_test` local, no desde la Lambda ni en `comparador_dev`.

## Tarea B — HU-01 #2: límite y `robots.txt` contra Wong real

**Script:** `tests/manual/medirLimiteWong.js`, **fuera de Jest y de CI** (el `testMatch` solo recoge
`tests/{unit,web,integration}/**/*.test.js`; el TESTER dejó una nota en `jest.config.js`).
**Una sola corrida real, el 2026-12-10**, con el `User-Agent` `ComparadorPreciosBot/0.1`, 2 peticiones por segundo y
las 5 búsquedas configuradas.

| Medida | Resultado |
|---|---|
| Peticiones | **11** (`robots.txt` + 5 búsquedas × 2 páginas) |
| Estados HTTP | `200` ×1 (`robots.txt`), `206` ×10 (búsquedas; es la respuesta normal de VTEX a una búsqueda paginada) |
| 429, 403 o 5xx | **0** |
| Máximo en cualquier ventana deslizante de 1000 ms (contando `robots.txt`) | **2** (límite 2) ✅ |
| Separación mínima entre peticiones | 441,9 ms |
| Duración total | 8,4 s |
| `robots.txt` pedido primero | ✅ |
| Rutas pedidas prohibidas por el `robots.txt` real para ese `User-Agent` | **0 de 10** (evaluadas con un intérprete RFC 9309 propio del script, sin usar el del scraper) |
| Resultado del scraper | `ok`, 485 productos leídos, DLQ vacía, 0 avisos o errores |

**Revisión del LEAD del script** (la corrida real no se repitió, porque toca un tercero): exige
`CONFIRMO_UNA_CORRIDA_WONG=si`; deja una marca para no correr dos veces; limita a Wong y a 12 peticiones
(`MAX_PETICIONES`); usa `SCRAPING_MAX_INTENTOS = 1`; se detiene ante 429, 403 o 5xx; no guarda respuestas de la web
en el repo. El LEAD repitió el modo `--simular` (sin red) y funciona; `eslint` y `prettier` están limpios.

### Límites

- Una corrida, **un solo comercio (Wong)**, desde una **IP local**. No cubre Plaza Vea ni Metro, ni la Lambda en AWS
  (otra IP y el encolado de SQS), ni la reacción real ante un 429 o 403 (nunca aparecieron; la parada se probó solo con
  `--simular-429`).
- Los tiempos son los de **salida** de las peticiones en el cliente; en el servidor pueden llegar con otro espaciado.
- Se corrió con `maxIntentos = 1`; en producción es 3. Los reintentos pasan por el mismo límite, pero esa ruta no se
  midió contra la web real.
- Es una foto de un día: no sustituye vigilar `429` y `403` en los logs de la Lambda.

## Definition of Done

| Punto | Resultado | Evidencia |
|---|---|---|
| Prueba de concurrencia reproducida | 🟢 | Corrida del LEAD: 6 pasan, 1 falla (el caso 6), 21 s |
| Causa del caso rojo | 🟢 | Verificada en `reagrupar.js` (líneas 308 y 229–230) |
| Medición contra Wong | 🟡 reportada | El LEAD no repitió la corrida real; revisó el script y repitió `--simular` |
| Lint y formato | 🟢 | `eslint` y `prettier --check` limpios sobre los tres archivos de código |
| Fuera de CI | 🟢 | `tests/manual/**` no coincide con ningún `testMatch` |
| Sin secretos | 🟢 | Informe y scripts sin credenciales; no se guardó ninguna respuesta de la web |
| Sin cambios de código de producto | 🟢 | El diff toca solo `tests/**`, `jest.config.js` (un comentario) e `informes/**` |
| Suite de integración verde | 🔴 | **Una prueba roja a propósito** (caso 6) hasta que el humano decida |

## Propiedad de rutas

| Commit | Archivos | Resultado |
|---|---|---|
| `692a0b6` `[TESTER]` | `tests/integration/hu02/reagruparConcurrente.test.js`, `tests/manual/medirLimiteWong.js`, `jest.config.js`, `informes/TESTER-VERIFICACION-HU01-HU02.md` | 🟢 rutas del TESTER |
| Commit `[LEAD]` de este veredicto | `informes/VEREDICTO-*`, `DEPLOY-PLAN.md`, `dashboard/` | 🟢 rutas del LEAD |

## Observaciones que no son `NO VERIFICADO` de las HU

1. **Wong da 485 productos desde una IP local y 298 y 299 desde la Lambda en AWS** (2026-12-10 07:58 y 11:00 UTC),
   con las mismas 5 búsquedas y el mismo tope de 100. No se ha explicado. **Abierta.**
2. **Tres pruebas de otras suites fallaron en la máquina del TESTER** al correr por error toda la integración:
   `reagrupar.test.js` (`[RG6] sin bloqueos…`) y `arnesReagrupar.test.js` (dos casos). Las tres miran `pid` y
   `client_port` en `pg_stat_activity` y reciben `pid: null`. El TESTER sospecha de Docker Desktop. **Sin verificar en
   `main`.**
3. **Notas de método:** pasar la ruta del archivo justo después de `--selectProjects integration` hace que Jest la
   tome como nombre de proyecto y ejecute **toda** la suite de integración. Le ocurrió al TESTER y al LEAD al
   reproducir; la forma correcta es poner `--selectProjects integration` al final, o con `=`.
