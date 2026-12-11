# VEREDICTO — Aceptación de los NO VERIFICADO que quedan (HU-01 a HU-04)

**Fecha:** 2026-12-10 · **Decidió:** el humano, a propuesta del LEAD · **Rama:** `chore/no-verificados-aceptados`
**Qué es esto:** el registro de cuatro `NO VERIFICADO` que **no se van a verificar ahora** y que el humano acepta
con los ojos abiertos. **Aceptar no es verificar:** estos puntos siguen sin comprobarse; lo que cambia es que
alguien con autoridad decidió convivir con ellos, sabiendo el riesgo y qué los cerraría de verdad.

> **Actualización (2026-12-10, después):** los puntos 1 y 2 de este registro se **verificaron de verdad**
> el mismo día y dejaron de ser aceptaciones: las 24 conexiones (la base aguanta 30 simultáneas, ver
> `informes/DEV-VERIFICACION-24-CONEXIONES.md`) y la concurrencia reservada (aplicada y verificada tras `deploy:dev`,
> ver `informes/VEREDICTO-HU-03.md`). Quedan aceptados el 3 y el 4. El resto del documento se conserva como
> estaba, porque describe lo que se decidió en su momento.

## Resumen

| # | Punto | Estado | Riesgo residual |
|---|---|---|---|
| 1 | HU-03 #4 — las 24 conexiones estimadas a la base | 🟢 verificado después (2026-12-10) | — |
| 2 | HU-03 #3 — concurrencia reservada funcionando | 🟢 verificado después (2026-12-10) | — |
| 3 | HU-01 #2 — límite de 2 peticiones por segundo y `robots.txt` contra las webs reales y desde la Lambda | 🟢 verificado para Wong (2026-12-10); ⚪ el resto aceptado con evidencia indirecta | Medio |
| 4 | HU-02 #2 — reagrupación a la vez que el scraper | 🔴 probado (2026-12-10): **falla**; hallazgo abierto, decisión pendiente | Pendiente de decisión |

## 1. HU-03 #4 — las 24 conexiones estimadas a la base

- **Qué dice el punto:** el plan estima 24 conexiones de la aplicación (10 + 10 + 3 + 1, las concurrencias
  reservadas) sobre `max_connections` = 79 de `db.t4g.micro`.
- **Lo que sí se midió** (`informes/DEV-VERIFICACION-CONEXIONES.md`): `max_connections` = **79** (3 reservadas,
  76 utilizables); cada instancia de Lambda usa **1** conexión; con 20 peticiones concurrentes el pico fue de
  **10** conexiones de la aplicación, igual a las 10 instancias que permitía la cuota de entonces.
- **Por qué se acepta como aritmética:** el techo teórico es la suma de las concurrencias máximas de las
  funciones con base (24), muy por debajo de 76. Además llegar a 24 en dev exigiría una carga artificial: el
  throttling de la API es de 20 peticiones por segundo y las Lambdas tardan ~30 ms, así que la demanda real de
  instancias simultáneas es baja.
- **Riesgo residual (bajo):** si se suben las reservas o se añaden funciones con acceso a la base, el techo
  cambia. **Recalcular** (`suma de concurrencias con base × 1 conexión`) cada vez que cambie la concurrencia
  reservada o se añada una función con base.
- **Qué lo verificaría de verdad:** una carga sostenida que alcance las 24 instancias simultáneas con la cuota
  actual (1000) y el conteo de `pg_stat_activity` durante la carga.

## 2. HU-03 #3 — concurrencia reservada funcionando

- **Qué dice el punto:** que las reservas `ReservedConcurrentExecutions` (10 / 10 / 3 / 1) se aplican y
  funcionan en AWS.
- **Estado real:** `dev` corre con las reservas en **0** (parche del PR #26 por la cuota de 10). El cambio para
  devolverlas está preparado en el **PR #38, en borrador y en espera** por decisión del humano. La cuota ya
  subió a **1000**, así que el bloqueo que causó el parche desapareció.
- **Evidencia disponible:** la plantilla valida (`sam validate --lint` en la rama `[dev]` con las reservas
  originales, repetido por el LEAD) y las condiciones `ReservaConcurrencia*` de `template.yaml` tratan `0`
  como «sin reserva».
- **Por qué se acepta:** es configuración que se ejercita al desplegar con reservas. Verificarla ahora exigiría
  fusionar el #38 y desplegar `dev`, y el humano prefirió dejarlo en espera.
- **Riesgo residual (medio):** la reserva nunca se aplicó con éxito en esta cuenta. El primer despliegue con
  reservas (`dev` o `prod`) podría fallar por una causa nueva.
- **Qué lo cerraría:** en el primer despliegue con reservas, `aws lambda get-function-concurrency` en las cuatro
  funciones y repetir la carga de 20 concurrentes sin 503. Con la cuota de 1000 y las reservas de 24, quedan más de
  100 sin reservar (el mínimo que exige AWS).

## 3. HU-01 #2 — límite de 2 peticiones por segundo y `robots.txt` contra las webs reales y desde la Lambda

> **Actualización (2026-12-10, después):** se verificó contra **Wong** desde una IP local (11 peticiones, máximo 2
> por ventana de 1 s, 0 bloqueos, `robots.txt` respetado); ver `informes/VEREDICTO-VERIFICACION-HU01-HU02.md`. Lo que sigue aceptado sin
> verificar es la Lambda, Plaza Vea, Metro y un 429 o 403 real. El resto de esta sección se conserva como estaba.

- **Qué dice el punto:** que el scraper no supera las 2 peticiones por segundo por comercio y que respeta
  `robots.txt`, comprobado contra las webs reales y desde la Lambda en AWS (donde también cuenta el encolado
  de SQS).
- **Evidencia indirecta que respalda la aceptación:**
  - Pruebas de contrato D1, D1b a D1d, D2 y D3: `scrapingResponsable.test.js` **12/12**, corridas por el
    TESTER y repetidas por el LEAD. D2 mide con una ventana deslizante y cuenta `robots.txt`.
  - **Dos corridas reales en AWS**, una manual (2026-12-10 07:58 UTC) y una programada (11:00 UTC, 06:00 Lima),
    contra Wong, Plaza Vea y Metro: 0 logs de error, cola y DLQ en 0 (886 y 898 productos cargados). Un 429 o un 403
    que se hubiera reintentado en silencio hasta tener éxito no habría dejado rastro, así que esto no demuestra
    que no hubo ninguno.
  - Un comercio que no resuelve falla sin romper la ejecución (`DLQ`, probada en AWS por los dos caminos).
- **Por qué se acepta:** medirlo contra las webs reales exige hacer varias peticiones a sitios de terceros, y el
  humano prefirió no hacerlo. La evidencia indirecta es consistente.
- **Riesgo residual (medio):** el scraper **no registra** las peticiones por segundo; un comercio podría
  bloquear la IP de la Lambda y el único síntoma serían errores 429 o 403 en los logs. Es el riesgo de scrapear
  sitios de terceros.
- **Qué lo cerraría:** una corrida del scraper local con un `fetch` instrumentado (marcas de tiempo) contra una
  sola tienda, unas 12 peticiones, con autorización del humano; o vigilar a diario los logs del scraper
  buscando `429` y `403`.

## 4. HU-02 #2 — reagrupación a la vez que el scraper

- **Estado:** ya estaba **aceptado sin verificar** por el humano (veredicto de HU-02 v5). Se ratifica.
- **Actualización (2026-12-10, después):** el caso **se probó y falla**. `db:reagrupar` serializa la *aplicación*
  con el bloqueo del scraper, pero **no la lectura**: lee todas las publicaciones sin bloqueo (`reagrupar.js:308`),
  y si el scraper confirma antes de que aplique, quedan grupos duplicados. Esto corrige la afirmación de más abajo.
  Detalle, causa y decisión pendiente en `informes/VEREDICTO-VERIFICACION-HU01-HU02.md`.
- **Mitigación existente:** recomendación operativa de ejecutarlo cuando no haya scraping (el programador corre a
  las 06:00 Lima). El DEV la siguió el 2026-12-10 (cola en 0 y sin invocaciones del scraper en la hora previa).
  *(Texto original, hoy corregido: «se serializa con el mismo bloqueo de aplicación que el scraper».)*
- **Riesgo residual:** pendiente de la decisión del humano (A: mantener la mitigación operativa; B: corregir el
  código y el contrato).

## Qué queda de cada HU tras la aceptación

| HU | NO VERIFICADO sin verificar | Cuáles |
|---|---|---|
| HU-01 | 1 | #2: verificado para Wong; Lambda, Plaza Vea, Metro y 429 real, aceptados |
| HU-02 | 1 | #2: probado, **falla**; hallazgo abierto |
| HU-03 | 0 | ninguno (#3 y #4 verificados el 2026-12-10) |
| HU-04 | 0 | ninguno |

Ningún punto queda **sin decisión**: cada uno está verificado o aceptado por el humano.

## Cuándo revisar estas aceptaciones

- Al **cambiar las concurrencias reservadas** o añadir una función con acceso a la base (punto 1).
- Al **primer despliegue con reservas**, sea `dev` (si se retoma el PR #38) o `prod` (punto 2).
- Si aparecen **errores 429 o 403** en los logs del scraper, o antes de dar el producto por estable (punto 3).
- Al cerrar la demo, para decidir si alguno se verifica de verdad (todos).
