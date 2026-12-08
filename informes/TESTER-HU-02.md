# Informe TESTER — HU-02 Reconocer el mismo producto por nombre similar

**Contrato:** `contratos/CONTRATO-HU-02.md` **v4** (Aprobado) · **Rama:** `feature/hu-02-agrupacion` ·
**Fecha:** 2026-12-08

Pruebas de caja negra sobre la interfaz observable del contrato: `npm run scrape:local`, las tablas
`publicacion` y `producto_grupo`, servidores falsos VTEX, la DLQ local y los logs JSON. No se leyó
ninguna ruta del DEV.

## Resumen de estado

| Estado | Qué |
|---|---|
| **NO EJECUTADAS** | Todas las pruebas que necesitan base: `comparador_test` no está disponible en este equipo (`ECONNREFUSED`; no hay variables `DB_*`) y, además, no tiene la migración de HU-02 (`producto_grupo`, `nombre_normalizado`, `pg_trgm`). Cada una corta con `NO EJECUTADA: …`. No se creó ninguna tabla ni extensión |
| Se ejecutan sin base | U4, M6 y D3 (configuración inválida): el comando debe salir con código ≠ 0 antes de pedir ninguna web |
| Por revisión | U2, U3, D4, I7 y partes de I3, I4, I6, I8 (ver más abajo) |

En la última corrida local: 99 pruebas de HU-02 escritas en 5 suites (6 pasan, 78 `NO EJECUTADAS`,
15 de M6/D3 fallan porque la configuración inválida todavía no se rechaza). **No se interpretan como
hallazgos**: las escribí sin el código del DEV (playbook, paso 6).

## Cómo se ejecutan

```
npm run test:integration -- --testPathPatterns hu02
```

Requisitos: `comparador_test` creada y migrada por el humano **con la migración de HU-02**
(incluye `CREATE EXTENSION pg_trgm`), variables `DB_*` en `.env`. Solo se leen y borran datos de los
comercios de prueba (`wong`, `plaza-vea`, `metro`) y los grupos que quedan sin publicaciones, siempre en
`comparador_test`. Nunca se toca `comparador_dev`.

Archivos nuevos (todos en rutas del TESTER):

- `tests/fixtures/hu02/contratoHu02.js` — nombres y valores del contrato (sección D como fixture).
- `tests/helpers/escenarioHu02.js`, `tests/helpers/baseHu02.js` — escenario (webs VTEX falsas, JSON con
  `marcas`/`terminosGenericos`/`variantes`, `UMBRAL_SIMILITUD`) y lectura de las tablas.
- `tests/helpers/baseHu01.js` — solo se exportó `conBase`.
- `tests/integration/hu02/{normalizacion,agrupacion,configuracion,persistenciaYResiliencia,esquema}.test.js`

## Caso del contrato → prueba

| Caso | Archivo · prueba | Estado |
|---|---|---|
| N1–N4 | `normalizacion` · `[N1]…[N4]` (más sinónimos de la tabla de unidades, decisión 2) | NO EJECUTADA |
| N5, N6 | `normalizacion` · `[N5]`, `[N6]` | NO EJECUTADA |
| N7 | `normalizacion` · formato (regex) y formato exacto (decisión 3) | NO EJECUTADA |
| G1–G3 | `agrupacion` · `[G1]`, `[G2]`, `[G3]` | NO EJECUTADA |
| G4 | `agrupacion` · `[G4]` (marcas distintas y tamaños distintos, umbral 0) | NO EJECUTADA |
| G5, G6 | `agrupacion` · `[G5]`, `[G6]` (dos pruebas: columnas y `nombre_display`) | NO EJECUTADA |
| G7 | `agrupacion` · `[G7]` | NO EJECUTADA |
| G8 | `agrupacion` · `[G8]` (inserta dos filas de `producto_grupo` con las mismas claves y el mismo resto; gana el menor `id`) | NO EJECUTADA |
| G9, G9b, G9c, G9d | `agrupacion` · `[G9]`…`[G9d]` | NO EJECUTADA |
| G10–G12 | `agrupacion` · `[G10]`, `[G11]`, `[G12]` | NO EJECUTADA |
| V1–V8 | `agrupacion` · `[V]` (V1, V3, V7, V8 con la clave `variantes`; V2, V4, V5 mismo grupo; V6 con umbral 0) | NO EJECUTADA |
| E1–E6 | `agrupacion` · `[E1]`…`[E6]`; E5 incluye la confirmación de la similitud con `pg_trgm` | NO EJECUTADA |
| U1 | `configuracion` · `[U1]` (calcula la similitud con `pg_trgm`; umbral ±0.05; además umbral estricto con similitud 1 y límites 0 y 1) | NO EJECUTADA |
| U4 | `configuracion` · `[U4]` (falta, vacía, espacios, no número, negativa, > 1) | se ejecuta sin base |
| M1–M5 | `configuracion` · `[M1]`…`[M5]` | NO EJECUTADA |
| M6 | `configuracion` · `[M6]` | se ejecuta sin base |
| D1, D2 | `configuracion` · `[D1]`, `[D2]` (dos pruebas) | NO EJECUTADA |
| D3 | `configuracion` · `[D3]` (`terminosGenericos` y `variantes` inválidos) | se ejecuta sin base |
| P1 | `agrupacion` · `[P1]` | NO EJECUTADA |
| R1 | `persistenciaYResiliencia` · `[R1]` (con filas previas y en la primera ejecución) | NO EJECUTADA |
| R2–R7 | `persistenciaYResiliencia` · `[R2]`…`[R7]` (R4 también con cambio de nombre, decisión 7) | NO EJECUTADA |
| I1–I5 | `esquema` · columnas, sin `categoria`/`categoria_id`, `nombre_normalizado`, clave foránea, índices (btree de 5 columnas y GIN de trigramas), `pg_trgm` | NO EJECUTADA |

## Por revisión (no hay prueba automática)

Revisión sugerida para el LEAD, sobre rutas del DEV que el TESTER no abre:

| Caso | Qué revisar |
|---|---|
| U2 | `.env.example` e `infra/template.yaml` documentan `UMBRAL_SIMILITUD` con valor inicial `0.6` |
| U3 | La plantilla SAM entrega al scraper `UMBRAL_SIMILITUD` desde `/comparador/{entorno}/UMBRAL_SIMILITUD` (Parameter Store), con permiso de lectura para el scraper, y el valor no está escrito en la plantilla ni en el código |
| D4, I7 | `scraper/` y `shared/` no contienen marcas, términos genéricos, variantes ni umbrales (por ejemplo: `gaseosa`, `zero`, `Coca`, `descremada`, `lata`, `0.6`) |
| I3 | La clave foránea se agrega `NOT VALID` y luego se valida (la prueba de `esquema` solo ve que existe) |
| I4 | Los índices se crean con `CONCURRENTLY` (fuera de transacción) |
| I6 | Ninguna sentencia de la migración toma un bloqueo que impida leer o escribir `publicacion` |
| I8 | El `down` deshace lo del `up` sin borrar `comercio` ni `publicacion` |

## NO VERIFICADO

- **R1, fallo dentro de la escritura en la base.** La interfaz observable solo permite provocar el
  fallo desde la web (a mitad de un comercio). Que falle la propia transacción de guardado o de
  agrupación necesitaría inyectar un fallo en el código o en la base; no se hace.
- **Calidad del agrupamiento con datos reales** (umbral 0.6): fuera de las webs falsas (contrato,
  "Datos reales").
- **Similitud de E5 contra `pg_trgm`:** ver pregunta 1.

## Preguntas al LEAD

Las dos preguntas abiertas de la v3 quedaron resueltas en la **v4** y las pruebas se ajustaron:

- **R7 (decisión 26):** `publicacionesAgrupadas` cuenta las publicaciones que pasaron de grupo nulo a no
  nulo en esa ejecución. `[R7]` exige 2 por comercio en la primera ejecución, 0 y 0 (`gruposCreados` y
  `publicacionesAgrupadas`) en la segunda, y `[R5]` exige 2 y 2 para publicaciones de HU-01.
- **G6 (decisión 27):** el orden de los comercios no está fijado. `[G6]` verifica que `nombre_display` sea el
  `nombre_original` de alguna publicación del grupo; `[R7]` solo exige la suma de `gruposCreados`.

Sigue abierta una sola cosa, que no bloquea:

1. **E5 / `pg_trgm`.** No se pudo confirmar contra `pg_trgm` porque `comparador_test` no está disponible.
   Con una implementación propia de trigramas da `similarity('arroz extra', 'arroz superior')` = 0.2857,
   que coincide con el ≈ 0.29 del contrato. `[E5]` exige 0.24 < valor < 0.34 contra la base real; si no se
   cumple, se escribe la pregunta y no se ajusta. Lo mismo vale para el par de U1 (0.50, calculado a mano).

## Supuestos tomados del contrato (para revisar si algo falla)

- N7 exacto (`"  ÁRROZ   Costeño – Extra!!  "` → `arroz costeno extra`) sale de la decisión 3.
- Los sinónimos de unidades de N salen de la tabla de la decisión 2.
- G6 con "Gaseosa Coca-Cola Zero Pack 6 x 330 ml": `resto_normalizado` = `''`, porque marca, genérico,
  variante, multipaquete y tamaño se quitan (sección N, G y D).
- `U1`/`E4` usan "estrictamente mayor": con restos idénticos (similitud 1) y `UMBRAL_SIMILITUD` = 1 no
  se agrupan (paso 6 del algoritmo).
- Datos de prueba por caso: dos comercios (Wong, Plaza Vea), un producto por comercio, un solo término
  de búsqueda; `brand` vacío cuando el caso lo pide.

## Vuelta 1 del veredicto (correcciones del TESTER)

- `[HU-01 B1]` ya no exige `grupo_id` nulo: exige no nulo y que apunte a una fila de `producto_grupo`.
- Aislamiento del entorno: el proceso hijo de `npm run scrape:local` ya no lee el `.env`
  (`tests/fixtures/sinDotenv.js`, cargado con `NODE_OPTIONS=--require`; anula `dotenv.config`). Solo recibe
  las `DB_*` del `.env` más las variables que entrega cada prueba (`UMBRAL_SIMILITUD` = 0.6 en el
  escenario de HU-01). Las pruebas "sin definir" ya no dependen del contenido del `.env`.
- Resultado con el `.env` local (que define todas las variables): `npm run test:integration`,
  **184 de 184 pasan**. NO VERIFICADO con un `.env` solo con `DB_*` (no se modificó el `.env` del usuario).
