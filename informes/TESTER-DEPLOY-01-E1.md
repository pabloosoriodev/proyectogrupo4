# Informe TESTER — DEPLOY-01, entrega 1 (Seguridad y base)

**Rama:** `chore/deploy-01` · **Fecha:** 2026-12-08 · **Spec:** `contratos/CONTRATO-DEPLOY-01.md`
**v6** (Aprobado 2026-12-08, decisiones 1–19) · **Encargo:** `encargos/ENCARGO-TESTER-DEPLOY-01-E1.md`

Pruebas de caja negra escritas contra el contrato, sin leer las rutas del DEV. Las pruebas leen en
tiempo de ejecución los archivos que el contrato declara observables (`infra/template.yaml`,
`infra/samconfig.toml`, `.nvmrc`, `package.json`, `db/setup-local.sql`); yo no los abrí. Se observa
por estas vías:

- **La plantilla:** leída con las etiquetas de CloudFormation y evaluada con los valores de los
  parámetros, como lo haría CloudFormation.
- **`samconfig.toml`:** entorno `prod`.
- **`comparador_test`:** conectado con cada usuario. Todo cambio se hace en una transacción que se
  deshace siempre. Nunca se toca `comparador_dev`.
- **Los comandos:** `npm run dev:api`, `npm run scrape:local`, `npm run db:check` y
  `npm run db:migrate`, apuntados a un PostgreSQL falso que registra usuario, contraseña y
  consultas. AWS es un servidor HTTP local que registra cualquier petición. Nunca se llama a AWS real.

**Historia:** escritas con la v4. La v5 quitó F3 (decisión 18), así que se borró su prueba. La v6
respondió mi pregunta sobre B3 (decisión 19: comercios solo para el orquestador) y la prueba se
ajustó a ella.

## Resultado de la ejecución (2026-12-08, Windows, Node 22.23.4, PostgreSQL 16 local)

| Comando | Resultado |
|---|---|
| `npm run test` (`unit` + `web`) | **código 0**: 9 suites, 87 pruebas en verde |
| `npm run test:integration` | **código 0**: 10 suites, 108 pruebas en verde (17 del Sprint 0 + 68 de HU-01 + 23 de DEPLOY-01) |
| `npm run lint` | **código 0** (ESLint y Prettier, incluye `tests/**`) |

Las 23 de integración de DEPLOY-01 se ejecutaron todas, comprobado con `--json`:

- `comparador_test` ya tiene los usuarios `comparador_api` y `comparador_scraper`.
- `.env` tiene `DB_API_*` y `DB_SCRAPER_*`.
- Ninguna quedó NO EJECUTADA.

## Caso del contrato → prueba

Estado: **E** = ejecutada en verde, **C** = verificación por comando del humano.

| Caso | Prueba | Estado |
|---|---|---|
| A (nombres) | `integration/deploy01/usuariosBase.test.js`: `current_user` con `DB_API_USER` es `comparador_api` y con `DB_SCRAPER_USER` es `comparador_scraper` | E |
| A, decisión 2 | `usuariosBase.test.js`: `comparador_app` sigue siendo dueño de `comercio` y `publicacion` | E |
| A1 API solo lee | `usuariosBase.test.js` `[A1]`: `SELECT` en las dos tablas funciona; `INSERT`, `UPDATE` y `DELETE` en las dos fallan con `42501` (6 pruebas) | E |
| A2 Scraper escribe precios | `usuariosBase.test.js` `[A2]`: `SELECT`, `INSERT` y `UPDATE` en `comercio` y `publicacion` funcionan (el `UPDATE` modifica 1 fila de cada una); `DELETE` en las dos falla con `42501` | E |
| A3 Nadie más cambia el esquema | `usuariosBase.test.js` `[A3]`: `CREATE TABLE` falla con `42501` para los dos usuarios | E |
| A (contraseñas fuera del archivo) | `usuariosBase.test.js`: ninguna contraseña de `.env` aparece en `db/setup-local.sql` | E |
| A4 Cada proceso usa su usuario | `integration/deploy01/usuarioPorProceso.test.js`, cada variable con un valor distinto: `dev:api` usa `DB_API_*`; `scrape:local` usa `DB_SCRAPER_*`; `db:check` y `db:migrate` siguen con `DB_USER`/`DB_PASSWORD` | E |
| A5 Todo sigue en verde | Las suites del Sprint 0 y de HU-01 corren con los usuarios nuevos según A4. `tests/fixtures/red.js` pisa también `DB_API_*` y `DB_SCRAPER_*` con credenciales ficticias, para que las reales nunca lleguen a un servidor de prueba | E |
| A6 Idempotente | Ejecutar `db/setup-local.sql` dos veces como `postgres` (ver abajo) | C |
| B1 Sin contraseñas en la plantilla | `unit/deploy01/plantillaSeguridad.test.js` `[B1]`: ninguna función (ni `Globals`) tiene `DB_PASSWORD`, `DB_API_PASSWORD` ni `DB_SCRAPER_PASSWORD`, y no existe `DbPassword` | E |
| B2 Una credencial por función | `plantillaSeguridad.test.js` `[B2]`: `DB_CREDENTIALS_PARAMETER` es el texto literal (sin evaluar, decisión 14): `/comparador/prod/db/api` en salud y `/comparador/prod/db/scraper` en scraper y orquestador | E |
| B3 Permiso mínimo (v6) | `plantillaSeguridad.test.js` `[B3, v6]`: con `Entorno` `prod` y `staging`, `ssm:GetParameter` solo sobre lo que lee cada función, y todos esos parámetros presentes (salud: db/api; scraper: db/scraper; orquestador: db/scraper y `/comparador/<Entorno>/comercios`). `[B3, decisión 19]`: ninguna otra función alcanza comercios, tampoco con comodines | E |
| B4 Formato del secreto | Documentación en `.env.example`, que el TESTER no lee por indicación del LEAD | Revisión del LEAD |
| B5 Local no cambia | `usuarioPorProceso.test.js`: sin `DB_CREDENTIALS_PARAMETER`, la API y el scraper usan las variables de A4 y no hacen ninguna petición al AWS falso (`AWS_ENDPOINT_URL`) | E |
| C1 Throttling | `plantillaSeguridad.test.js` `[C1]`: parámetros con `Default` 20 y 40; `DefaultRouteSettings` del `HttpApi` de la salud evalúa a 20/40, y a 55/66 al cambiar los parámetros | E |
| C2 Concurrencia reservada | `[C2]` × 3: parámetros con `Default` 10, 3 y 1; `ReservedConcurrentExecutions` de cada función toma el valor por defecto y 7 al cambiarlo | E |
| C3 Cero = sin reserva | `[C3]` × 3: con el parámetro en 0, la función no tiene `ReservedConcurrentExecutions` | E |
| C4 Sin caché | `usuarioPorProceso.test.js`: 3 peticiones a `/v1/health` → 3 respuestas 200 y al menos 3 `SELECT 1` recibidos por el PostgreSQL falso | E |
| C5 Límite del evento SQS | `[C5]`: con 2, 3 y 5, `ScalingConfig.MaximumConcurrency` es igual; con el valor por defecto es 3; con 0 se omiten `MaximumConcurrency` y `ReservedConcurrentExecutions` | E |
| C6 Valores válidos | `[C6]`: la definición de `ScraperReservedConcurrency` rechaza 1, -1 y 2,5 y admite 0, 2 y 3. Vale cualquier forma: `AllowedPattern`, `AllowedValues` o `MinValue`/`MaxValue` | E |
| E1 `samconfig.toml` (v4) | `unit/deploy01/samconfig.test.js`: valores de `stack_name`, `region`, `confirm_changeset`, `capabilities` y `resolve_s3`; los 11 overrides de la v4; `DbHost`, `CorsAllowedOrigin` y `ScrapingUserAgent` fuera, con un comentario que los nombra; todo parámetro restante presente; los que tienen `Default` explícitos con ese valor; cada override existe en la plantilla y su valor lo admite | E |
| E2 Sin secretos | `samconfig.test.js` `[E2]`: ninguna clave ni override con nombre de contraseña, clave o token; ningún `AKIA…`/`aws_secret_access_key`; ninguna contraseña de `.env` en el archivo | E |
| F1 `.nvmrc` | `unit/deploy01/versionNode.test.js` `[F1]`: contenido `22.23.4` | E |
| F2 `engines` | `versionNode.test.js` `[F2]`: `{ "node": "22.x", "npm": "10.x" }` | E |

Las secciones D, G y H son de la entrega 2 y no se prueban todavía.

## Verificación por comando (A6)

El humano ejecuta `db/setup-local.sql` dos veces seguidas como `postgres` en `comparador_test`, y
debe terminar sin errores las dos veces. Después corre `npm run test:integration`: A1–A3 deben
seguir en verde, porque solo cambian contraseñas y permisos. El TESTER no conoce la contraseña de
`postgres` (decisión 13).

## Archivos

- `tests/fixtures/deploy01/contratoDeploy01.js`: nombres y valores del contrato v6 (usuarios,
  variables, secretos, parámetros, overrides de la v4, `.nvmrc`, `engines`).
- `tests/helpers/plantillaCfn.js`: lee la plantilla con las etiquetas de CloudFormation y evalúa
  `Ref`, `Fn::If`, las condiciones y `AWS::NoValue` con los valores de los parámetros. Identifica las
  funciones por lo que hacen, porque los nombres lógicos los decide el DEV:
  - salud: evento `HttpApi` en `/v1/health`;
  - scraper: evento SQS;
  - orquestador: destino de la programación diaria.

  También junta los permisos IAM de cada función (sentencias, plantillas de SAM, rol, políticas
  adjuntas) y valida valores de parámetros como CloudFormation.
- `tests/helpers/samconfig.js`: lector del subconjunto TOML de `samconfig.toml` y de
  `parameter_overrides` (texto o lista). El repo no tiene un parser TOML y `package.json` es del DEV.
- `tests/helpers/postgresFalso.js`: PostgreSQL falso (protocolo v3). Registra usuario, base y
  contraseña, y responde `SELECT 1` por consulta simple y extendida, o rechaza con `28P01`.
- `tests/helpers/usuariosBase.js`: conexiones a `comparador_test` con cada usuario y transacciones
  que se deshacen siempre.
- `tests/helpers/scrapeLocal.js`: ahora exporta `ejecutarComandoNpm(script)`. `ejecutarScrapeLocal`
  la usa y no cambia de comportamiento.
- `tests/fixtures/red.js`: `CREDENCIALES_FICTICIAS` también pisa `DB_API_*` y `DB_SCRAPER_*` (A5).
- Pruebas del propio arnés:
  - `tests/unit/postgresFalso.test.js` (2 pruebas);
  - `tests/unit/lectoresDeploy01.test.js` (7 pruebas, con textos propios, sin archivos del DEV).
- Suites del contrato:
  - `tests/unit/deploy01/plantillaSeguridad.test.js`
  - `tests/unit/deploy01/samconfig.test.js`
  - `tests/unit/deploy01/versionNode.test.js`
  - `tests/integration/deploy01/usuariosBase.test.js`
  - `tests/integration/deploy01/usuarioPorProceso.test.js`

## Cómo se corren

Requisitos:

- PostgreSQL local con `comparador_test` migrada y con `db/setup-local.sql` ya ejecutado.
- `.env` con `DB_API_USER`, `DB_API_PASSWORD`, `DB_SCRAPER_USER` y `DB_SCRAPER_PASSWORD`.
- Ningún `npm run dev:api` levantado.

Sin esas variables o sin los usuarios, la suite de A falla con `NO EJECUTADA: …` en el `beforeAll`.

```
npm run test               # unit + web (B, C, E, F y el arnés)
npm run test:integration   # Sprint 0 + HU-01 + DEPLOY-01 A, A4, B5, C4
npm run lint
```

`npm run db:migrate` solo se ejecuta contra el PostgreSQL falso, que rechaza la autenticación. Ese
proceso además lleva `DB_NAME=tester_sin_base` y sin `DATABASE_URL`/`PG*`, así que no migra ninguna
base.

## NO EJECUTADO / NO VERIFICADO

- **A6:** verificación por comando del humano (arriba). No se automatizó porque exige la
  contraseña de `postgres`.
- **B4:** su entrada es `.env.example`, que el TESTER no lee por indicación del LEAD. Queda para
  revisión del LEAD.
- **A en `comparador_dev`:** las pruebas solo se conectan a `comparador_test`. Que `setup-local.sql`
  también se aplicó en `comparador_dev` (decisión 13) queda NO VERIFICADO.
- **Plantilla en AWS:** NO VERIFICADA hasta el primer despliegue. B y C se verifican evaluando el
  YAML, no con CloudFormation ni con `sam validate` (D9 es de la entrega 2).
- **C6, semántica de `AllowedPattern`:** el validador aplica `AllowedPattern` sobre el valor
  completo y con cualquier `Type`. La documentación de CloudFormation lo describe para parámetros
  `String`. Si el DEV usó `Type: Number` con `AllowedPattern`, conviene confirmarlo en el veredicto
  con `sam validate --lint` o con el primer despliegue.
- **C4 en AWS:** se verifica que el handler local ejecuta `SELECT 1` en cada petición. Que el
  `HttpApi` desplegado no cachee queda NO VERIFICADO; HTTP API no tiene caché propia.
- **B5, "nunca se llama a AWS":** se observa con `AWS_ENDPOINT_URL`/`AWS_ENDPOINT_URL_SSM` hacia un
  servidor local. Un cliente que ignore esas variables no quedaría registrado.
- **F3:** quitado del contrato en la v5 (decisión 18). Ningún caso prueba `.npmrc`.

## Preguntas para el LEAD

Ninguna abierta. La pregunta sobre B3 (parámetro de comercios) la respondió la v6 (decisión 19).
