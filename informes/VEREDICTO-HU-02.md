# Veredicto — HU-02 Reconocer el mismo producto por nombre similar

**Fecha:** 2026-12-08 · **LEAD** · **Rama:** `feature/hu-02-agrupacion` (base `main` `fabb083`, HEAD `42d1eb6`)
**Spec:** `contratos/CONTRATO-HU-02.md` **v4** (aprobado por el humano el 2026-12-08)
**Entregas:**
- TESTER `42d1eb6` — `informes/TESTER-HU-02.md` (pruebas en `bec1476`, ajuste a v4 en `42d1eb6`)
- DEV `16ab724` — `informes/DEV-HU-02.md` (código en `6749439`)

## Resultado

**🟡 Sin veredicto final: NO VERIFICADO. No hay ningún 🔴 y no hubo devoluciones, pero la
agrupación no se pudo ejecutar contra PostgreSQL.** Todo lo que depende de `pg_trgm` y de las
consultas SQL (casos G, V, E, U1, P1, R y el esquema I1–I5) queda sin evidencia ejecutada. No se
pone en verde por inspección ni por lo que dicen los informes.

Causa única: la base de pruebas `comparador_test` no está disponible desde este entorno (sin
`.env` ni variables `DB_*`) y la migración de HU-02 no se aplicó. La crea y migra el humano
(decisión 29 de HU-01; `CLAUDE.md` exige su confirmación).

## Cómo se verificó

- **Node v24.21.0**, no la 22.23.4 del proyecto (la terminal solo tiene 18 y 24). Los resultados
  están con v24: **NO VERIFICADO con Node 22**.
- Se ejecutó en la carpeta del proyecto (no en un clon limpio).

| Comando | Resultado |
|---|---|
| `npm run lint` | código 0 (la primera corrida falló por formato en un archivo del TESTER; el commit `42d1eb6` lo corrigió) |
| `npm run test` (unitarias y web) | código 0 — 4 suites, **22/22** |
| `npm run build:scraper` | código 0 — "Lambdas de scraping empaquetadas" |
| `npm run test:integration` | código 1 — 12 suites con fallo y 1 en verde; **160 fallan con "NO EJECUTADA: no se pudo usar la base de pruebas comparador_test"** (incluyen las 85 de HU-01 y Sprint 0, que no pueden correr sin la base) y **24 pasan**. Ningún fallo es una aserción de comportamiento |
| `sam validate --lint` | no se pudo ejecutar: `sam` no está instalado aquí |

## Matriz de trazabilidad (contrato v4 → evidencia)

| Casos | Resultado | Evidencia |
|---|---|---|
| N1–N7 normalización | NO VERIFICADO | Pruebas escritas en `tests/integration/hu02/normalizacion.test.js`, no ejecutadas. El DEV probó `normalizar.js` con un script ad hoc (19 nombres), pero eso no es evidencia del LEAD |
| G1–G12 agrupación | NO VERIFICADO | `agrupacion.test.js`, no ejecutada (necesita `pg_trgm`) |
| V1–V8 variantes; E1–E6 restos vacíos | NO VERIFICADO | Ídem |
| U1 el umbral decide | NO VERIFICADO | Ídem. Par de U1 (0.50) calculado a mano |
| E5 similitud ≈ 0.29 | NO VERIFICADO | El TESTER lo recalculó con su propia implementación de trigramas (0.2857); falta confirmarlo con `pg_trgm` real |
| U4 falta o es inválido `UMBRAL_SIMILITUD` | 🟢 | `tests/integration/hu02/configuracion.test.js` (las pruebas que no usan la base pasan; el informe del TESTER cuenta 6) |
| M1–M6, D1–D3 diccionarios | NO VERIFICADO (M6, D3 parcial 🟢 por prueba de configuración) | `configuracion.test.js` y `agrupacion.test.js`; solo corren las que no usan base |
| P1 las dos filas siguen; P2 fuera de HU-02 | NO VERIFICADO / 🟢 | P1 en `persistenciaYResiliencia.test.js`, no ejecutada; P2 no se entrega (decisión 13) |
| R1–R7 persistencia, resiliencia, log | NO VERIFICADO | `persistenciaYResiliencia.test.js`, no ejecutada. R1 con fallo dentro de la transacción: el TESTER lo declara `NO VERIFICADO` por diseño (no hay forma de provocarlo desde la interfaz observable) |
| I1–I5 migración creada | NO VERIFICADO | `esquema.test.js`, no ejecutada |
| I6 No bloqueante | 🟢 revisión | `db/migrations/1796700000000_producto-grupo.js:15` (`pg_trgm`), `:19` (tabla nueva), `:32` (columna nula sin valor por defecto), `:43` y `:48` (clave foránea `NOT VALID` y `VALIDATE`), `:51` y `:55` (índices `CONCURRENTLY`). `ADD CONSTRAINT … NOT VALID` toma un bloqueo breve de escritura; la validación no bloquea lecturas ni escrituras |
| I7 / D4 Sin valores fijos | 🟢 revisión | Búsqueda de `gaseosa`, `descremada`, `coca`, `zero`, `botella` y `0.6` en `scraper/src` y `shared/src`: sin resultados. El umbral entra por `shared/src/config.js:78-94` |
| I8 `down` reversible | 🟢 revisión (ejecución NO VERIFICADO) | `…producto-grupo.js:65-68`: quita la clave foránea, deja `grupo_id` nulo, quita la columna y la tabla; no borra `comercio` ni `publicacion` |
| U2 valor inicial `0.6` | 🟢 revisión | `.env.example:39` (`UMBRAL_SIMILITUD=0.6`) y `infra/template.yaml:47` (texto descriptivo) |
| U3 En AWS | 🟢 revisión (`sam validate` NO VERIFICADO) | `infra/template.yaml:184` (`UMBRAL_SIMILITUD_PARAMETER_NAME` = `/comparador/${Entorno}/UMBRAL_SIMILITUD`) y `:191-192` (`SSMParameterReadPolicy` del scraper); el valor no está en la plantilla ni en el código |
| Decisiones 11–27 | NO VERIFICADO salvo lo anterior | Dependen de la ejecución contra PostgreSQL |

## Propiedad de rutas

Se revisó `git log fabb083..HEAD --name-only` (todos los commits del ciclo, con prefijo):

| Commit | Prefijo | Archivos | Resultado |
|---|---|---|---|
| `2d1c06f` | `[DEV]` | `.gitignore` | 🟢 ruta de DEV |
| `3455972`, `a702319` | `[LEAD]` | `adrs/**`, `TECH-DESIGN.md`, `hus/**`, `contratos/**`, `encargos/**` | 🟢 rutas de LEAD/humano |
| `bec1476`, `42d1eb6` | `[TESTER]` | `tests/**`, `informes/TESTER-HU-02.md` | 🟢 |
| `6749439`, `16ab724` | `[DEV]` | `scraper/**`, `shared/**`, `db/**`, `infra/**`, `.env.example`, `informes/DEV-HU-02.md` | 🟢 |

Sin hallazgos de propiedad de rutas; todos los commits llevan prefijo.

## Devoluciones

Ninguna. No hay ningún caso en rojo.

## Observaciones

- El DEV tomó decisiones que el contrato no fijaba (`informes/DEV-HU-02.md`, "Decisiones de
  implementación"): bloqueo de aplicación (`pg_try_advisory_xact_lock`) para serializar la
  agrupación entre comercios, `pack` sin cantidad no es multipaquete, varias variantes de la misma
  dimensión llevan ambas en la clave, un número suelto sin unidad no es tamaño y `.` o `,` siempre
  son decimales ("1.500 ml" = 1,5 ml). Pasan al humano; si alguna debe ser distinta, es una v5.
- El parámetro `/comparador/{entorno}/UMBRAL_SIMILITUD` no lo crea la plantilla (igual que
  `/comercios`); hay que crearlo aparte antes de desplegar.
- El TESTER dejó la similitud de E5 y de U1 con una banda (0.24–0.34 para E5): si la base real da
  otro valor, el TESTER escribe la pregunta; no se ajusta.

## NO VERIFICADO para decisión humana

1. **Todo lo que toca PostgreSQL** (casos G, V, E, U1, P1, R, I1–I5 y I8 ejecutado): hace falta
   `comparador_test` con la migración `1796700000000_producto-grupo` aplicada.
2. **Similitud real de `pg_trgm`** para E5 y U1.
3. **`CREATE EXTENSION pg_trgm`:** puede requerir un usuario con más permisos que `comparador_app`.
4. **Node 22.23.4** (se usó v24.21.0).
5. **`sam validate`** y despliegue (decisión 13 de HU-01).
6. **Calidad con datos reales** (umbral 0.6) y webs reales.

## Para cerrar

Con `comparador_test` creada y migrada (con confirmación del humano), el LEAD repite
`npm run test:integration` y completa esta matriz. Si todo pasa, se abre el PR con la matriz en
la descripción. No se hizo push ni merge.
