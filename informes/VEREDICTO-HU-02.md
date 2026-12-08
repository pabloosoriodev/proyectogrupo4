# Veredicto — HU-02 Reconocer el mismo producto por nombre similar

**Fecha:** 2026-12-08 · **LEAD** · **Rama:** `feature/hu-02-agrupacion` (base `main` `fabb083`)
**Spec:** `contratos/CONTRATO-HU-02.md` **v4** (aprobado por el humano el 2026-12-08)
**Entregas:**
- TESTER `42d1eb6` — `informes/TESTER-HU-02.md` (pruebas en `bec1476`, ajuste a v4 en `42d1eb6`)
- DEV `16ab724` — `informes/DEV-HU-02.md` (código en `6749439`)

## Resultado

**🟢 El código del DEV cumple el contrato. 🟡 Veredicto final en espera de una devolución al TESTER
(vuelta 1) sobre dos pruebas de HU-01 y sobre el aislamiento de las pruebas.** No hay ningún caso de
HU-02 en rojo.

Con una base PostgreSQL 16 real, la agrupación se ejecutó de punta a punta: **181 de 184 pruebas de
integración pasan** (las 99 de HU-02, salvo una, y las de HU-01 y Sprint 0). Los 3 fallos no son del
código del DEV (ver "Devoluciones"). El humano autorizó la migración antes de aplicarla.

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
| `npm run test:integration` con `.env` que define `UMBRAL_SIMILITUD` y `SCRAPING_MAX_INTENTOS` | código 1 — **181 pasan, 3 fallan**, 10 suites en verde y 3 con fallo |
| Las pruebas "sin definir" con un `.env` solo con `DB_*` | **3 pasan, 0 fallan** (U4 "sin definir" y E2 "`SCRAPING_MAX_INTENTOS` sin definir" pasan en un entorno limpio) |
| `npm run test:integration` con `.env` solo con `DB_*` | falla cerca de 40 pruebas de HU-01 (capturaProductos, configuracionYLogs y otras): `scrape:local` exige ahora `UMBRAL_SIMILITUD` (U4) y las pruebas de HU-01 no la entregan |
| `sam validate --lint` | no se pudo ejecutar: `sam` no está instalado aquí |

## Matriz de trazabilidad (contrato v4 → evidencia)

| Casos | Resultado | Evidencia |
|---|---|---|
| N1–N7 normalización | 🟢 | `tests/integration/hu02/normalizacion.test.js`, en verde |
| G1–G12 agrupación | 🟢 | `agrupacion.test.js`, en verde, contra `pg_trgm` real |
| V1–V8 variantes; E1–E6 restos vacíos | 🟢 | `agrupacion.test.js`, en verde |
| U1 el umbral decide | 🟢 | `agrupacion.test.js` / `configuracion.test.js`, en verde |
| E5 similitud ≈ 0.29 | 🟢 | `SELECT similarity('arroz extra','arroz superior')` = 0.2857 |
| U4 falta o es inválido `UMBRAL_SIMILITUD` | 🟢 en entorno limpio | `configuracion.test.js`: 6 variantes en verde; "sin definir" en verde con `.env` solo con `DB_*`, rojo si el `.env` ya define la variable (ver devolución 2) |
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

Se revisó `git log fabb083..HEAD --name-only` en el veredicto anterior y no hay commits nuevos del
DEV ni del TESTER desde entonces: todos llevan prefijo y tocan solo las rutas de su rol. **Sin
hallazgos.**

## Devoluciones (vuelta 1)

**Al TESTER**, con el punto exacto y la spec:

1. **`tests/integration/hu01/capturaProductos.test.js` caso [B1] (línea 79) exige `grupo_id: null`
   ("decisión 11").** Esa decisión de HU-01 decía que `grupo_id` queda nulo "hasta HU-02", y el
   contrato HU-02 (casos G, R5 y "Interfaz observable") hace que la agrupación asigne un
   `grupo_id` no nulo a toda publicación guardada. La prueba exige lo contrario de la spec vigente.
   Ajustarla: `grupo_id` no nulo y que apunte a una fila de `producto_grupo`.
2. **Aislamiento de las pruebas del entorno.** Las pruebas de HU-01 que ejecutan `scrape:local` no
   entregan `UMBRAL_SIMILITUD` y dependen de que el `.env` la defina; y las pruebas "sin definir"
   (HU-02 U4 y HU-01 E2 `SCRAPING_MAX_INTENTOS`) fallan si el `.env` la define, porque el proceso
   hijo la vuelve a leer con `dotenv`. No existe un `.env` con el que las dos conjuntos pasen. Las
   pruebas deben pasar `UMBRAL_SIMILITUD` (y el resto de variables de HU-01) en el entorno de cada
   proceso hijo y no depender de lo que contenga el `.env` del usuario (por ejemplo, apuntando
   `dotenv` a un archivo inexistente). Spec: contrato HU-02, U4 ("falta o es inválido") y
   "Nombres que no se negocian".

No hay devolución al DEV: el código cumple el contrato.

## Observaciones

- Decisiones del DEV que el contrato no fijaba (bloqueo de aplicación `pg_try_advisory_xact_lock`,
  `pack` sin cantidad, varias variantes de la misma dimensión, número suelto sin unidad, `.` o `,`
  como decimales): **el humano debe revisarlas** (`informes/DEV-HU-02.md`).
- El parámetro `/comparador/{entorno}/UMBRAL_SIMILITUD` no lo crea la plantilla; hay que crearlo
  aparte antes de desplegar.
- El contenedor `comparador-pg-test` y el `.env` local (ignorado por git) quedan en la máquina del
  humano. Para detenerlo: `docker rm -f comparador-pg-test`.

## NO VERIFICADO para decisión humana

1. **Node 22.23.4** (se usó v24.21.0).
2. **`sam validate`** y despliegue (decisión 13 de HU-01).
3. **R1 con fallo dentro de la transacción** (no hay forma de provocarlo desde la interfaz).
4. **`down` ejecutado** (solo revisado).
5. **Calidad con datos reales** (umbral 0.6) y webs reales.

## Para cerrar

Cuando el TESTER entregue las dos correcciones, el LEAD repite `npm run test:integration` en un
entorno limpio y, con los 184 en verde, abre el PR con la matriz en la descripción. No se hizo push
ni merge.
