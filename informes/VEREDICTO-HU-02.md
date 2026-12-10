# Veredicto — HU-02 Reconocer el mismo producto por nombre similar

**Fecha:** 2026-12-08 · **LEAD** · **Rama:** `feature/hu-02-agrupacion` (base `main` `fabb083`)
**Spec:** `contratos/CONTRATO-HU-02.md` **v4** (aprobado por el humano el 2026-12-08)
**Entregas:**
- TESTER `aa813c1` — `informes/TESTER-HU-02.md` (pruebas en `bec1476`, ajuste a v4 en `42d1eb6`, vuelta 1 en `aa813c1`)
- DEV `16ab724` — `informes/DEV-HU-02.md` (código en `6749439`)

## Resultado

**🟢 Cumple (vuelta 1 resuelta).** Con una base PostgreSQL 16 real, la agrupación se ejecutó de
punta a punta: **184 de 184 pruebas de integración pasan**, con dos configuraciones distintas del
`.env` (completo y solo con `DB_*`), más lint, las 22 unitarias y el build. No hay ningún caso en
rojo. El humano autorizó la migración antes de aplicarla.

Queda **NO VERIFICADO** lo que no se pudo comprobar aquí (ver abajo) y la revisión humana de las
decisiones del DEV que el contrato no fijaba. El PR no se abre hasta que el humano acepte eso.

## Cómo se verificó

- Base: contenedor **`comparador-pg-test`** (`postgres:16`, puerto 55432, aparte del otro
  PostgreSQL que corre en la máquina), con `comparador_test`, el usuario `comparador_app` y la
  extensión `pg_trgm 1.6` creada por el superusuario. Es una base local y desechable.
- Migración aplicada con `npm run db:migrate`, con confirmación del humano.
- **Node v24.21.0**, no la 22.23.4 del proyecto: **NO VERIFICADO con Node 22**.
- Se ejecutó en la carpeta del proyecto (no en un clon limpio).

| Comando | Resultado |
|---|---|
| `npm run db:migrate` (`comparador_test`) | código 0 — `1793155625595_base`, `1794977884792_comercio-publicacion`, `1796700000000_producto-grupo`. `\d producto_grupo`: columnas, `CHECK`, `producto_grupo_claves_idx` (btree) y `producto_grupo_resto_trgm_idx` (GIN `gin_trgm_ops`), clave foránea `publicacion_grupo_id_fkey` |
| `SELECT similarity('arroz extra','arroz superior')` | **0.2857** — coincide con el ≈ 0.29 del contrato (caso E5) |
| `npm run lint` | código 0 |
| `npm run test` (unitarias y web) | código 0 — 4 suites, **22/22** |
| `npm run build:scraper` | código 0 |
| `npm run test:integration` con `.env` completo (con `UMBRAL_SIMILITUD` y `SCRAPING_MAX_INTENTOS`) | código 0 — 13 suites, **184/184** |
| `npm run test:integration` con `.env` solo con `DB_*` | código 0 — 13 suites, **184/184** |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| (antes de la vuelta 1, commit `bec1476`/`42d1eb6`) | 181 pasaban y 3 fallaban: [B1] de HU-01 con `grupo_id` nulo, y las dos pruebas "sin definir" que dependían del `.env` |
| `sam validate --lint` | no se pudo ejecutar: `sam` no está instalado aquí |

## Matriz de trazabilidad (contrato v4 → evidencia)

| Casos | Resultado | Evidencia |
|---|---|---|
| N1–N7 normalización | 🟢 | `tests/integration/hu02/normalizacion.test.js`, en verde |
| G1–G12 agrupación | 🟢 | `agrupacion.test.js`, en verde, contra `pg_trgm` real |
| V1–V8 variantes; E1–E6 restos vacíos | 🟢 | `agrupacion.test.js`, en verde |
| U1 el umbral decide | 🟢 | `agrupacion.test.js` / `configuracion.test.js`, en verde |
| E5 similitud ≈ 0.29 | 🟢 | `SELECT similarity('arroz extra','arroz superior')` = 0.2857 |
| U4 falta o es inválido `UMBRAL_SIMILITUD` | 🟢 | `configuracion.test.js`: las 6 variantes en verde, con cualquiera de los dos `.env` (el `scrape:local` de las pruebas ya no lee el `.env`: `tests/fixtures/sinDotenv.js`) |
| M1–M6, D1–D3 diccionarios | 🟢 | `configuracion.test.js` y `agrupacion.test.js`, en verde |
| P1 las dos filas siguen; P2 fuera de HU-02 | 🟢 | `persistenciaYResiliencia.test.js`, en verde |
| R1–R7 persistencia, resiliencia, log | 🟢 (R1 con fallo en la transacción: NO VERIFICADO por diseño) | `persistenciaYResiliencia.test.js`, en verde. El TESTER declara que no hay forma de provocar un fallo dentro de la transacción desde la interfaz observable |
| I1–I5 migración creada | 🟢 | `esquema.test.js`, en verde; `\d producto_grupo` arriba |
| I6 No bloqueante | 🟢 revisión | `db/migrations/1796700000000_producto-grupo.js:15`, `:19`, `:32`, `:43`, `:48`, `:51`, `:55` |
| I7 / D4 Sin valores fijos | 🟢 revisión | Búsqueda de términos del contrato en `scraper/src` y `shared/src`: sin resultados; umbral en `shared/src/config.js:78-94` |
| I8 `down` | 🟢 revisión (ejecución NO VERIFICADO) | `…producto-grupo.js:65-68` |
| U2 / U3 valor inicial y parámetro en AWS | 🟢 revisión (`sam validate` NO VERIFICADO) | `.env.example:39`; `infra/template.yaml:47`, `:184`, `:191-192` |
| Decisiones 11–27 | 🟢 | Reflejadas en los casos anteriores |

## Propiedad de rutas

Se revisó `git log fabb083..HEAD --name-only`. El único commit nuevo del ciclo, `aa813c1`
(`[TESTER]`), toca `tests/fixtures/sinDotenv.js`, `tests/helpers/escenarioHu01.js`,
`tests/helpers/scrapeLocal.js`, `tests/integration/hu01/capturaProductos.test.js` e
`informes/TESTER-HU-02.md`: todo dentro de las rutas del TESTER. Los demás commits llevan prefijo y
tocan solo las rutas de su rol. **Sin hallazgos.**

## Devoluciones

**Vuelta 1 al TESTER (resuelta en `aa813c1`):**
1. HU-01 [B1] exigía `grupo_id: null`; ahora exige `grupo_id` no nulo con una fila en `producto_grupo`.
2. `scrape:local` de las pruebas ya no lee el `.env`, y las pruebas de HU-01 pasan `UMBRAL_SIMILITUD`
   de forma explícita.

Verificadas por el LEAD con la suite completa en dos configuraciones de `.env`. No hubo devolución
al DEV.

## Observaciones

- Decisiones del DEV que el contrato no fijaba (bloqueo de aplicación `pg_try_advisory_xact_lock`,
  `pack` sin cantidad, varias variantes de la misma dimensión, número suelto sin unidad, `.` o `,`
  como decimales): **el humano debe revisarlas** (`informes/DEV-HU-02.md`).
- El parámetro `/comparador/{entorno}/UMBRAL_SIMILITUD` no lo crea la plantilla; hay que crearlo
  aparte antes de desplegar.
- El contenedor `comparador-pg-test` y el `.env` local (ignorado por git) quedan en la máquina del
  humano. Para detenerlo: `docker rm -f comparador-pg-test`.

## Verificación con Node 22 (2026-12-08, posterior)

Tras instalar Node 22.23.4 y SAM CLI 1.174.1, el control se repitió en un `git clone` limpio, fuera de
OneDrive, de la rama que contiene este código (`feature/deploy-01-entrega-1`, que sale de esta rama):
`npm ci`, `npm run lint`, `npm run build`, `sam validate --lint --template-file infra/template.yaml`
("is a valid SAM Template") y **`npm run test:integration` 202/202** con **Node v22.23.4 / npm 10.9.9**,
contra `comparador_test`. Queda cerrado el NO VERIFICADO de Node 22 y de `sam validate` de este
veredicto. El despliegue real a AWS queda fuera de HU-02 (decisión 13 de HU-01).

## NO VERIFICADO para decisión humana

1. **R1 con fallo dentro de la transacción** (no hay forma de provocarlo desde la interfaz).
2. **`down` ejecutado** (solo revisado).
3. **Calidad con datos reales** (umbral 0.6) y webs reales.

## Para cerrar

> **Superado:** ver «Cierre (2026-12-09)» al final. Este texto se conserva tal como se escribió al dictar el veredicto.

El LEAD abre el PR con la matriz en la descripción **cuando el humano acepte los NO VERIFICADO y
revise las decisiones del DEV**. No se hizo push ni merge.

## Cierre (2026-12-09)

- **Mergeado a `main`** con el PR #6. El humano aceptó los NO VERIFICADO y las decisiones del DEV el 2026-12-08 (está en la descripción del PR) y lo confirmó el 2026-12-09.
- **El NO VERIFICADO 3 (calidad con datos reales) se comprobó después y no se cumple.** Con los datos de `comparador_dev` hay grupos que mezclan productos distintos. Por ejemplo, el grupo 612 junta tortas de 6, 10 y 16 porciones. Bajar o subir el umbral no lo arregla.
- Se corrige en la **v5 del contrato** (`contratos/CONTRATO-HU-02.md`, PR #19, aprobada el 2026-12-09): regla de palabras y números y comando `npm run db:reagrupar`. Está en construcción en `feature/hu-02-v5` y tendrá su propio veredicto.
