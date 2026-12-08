# Veredicto — DEPLOY-01 Preparación del despliegue, entrega 1 (Seguridad y base)

**Fecha:** 2026-12-08 · **LEAD** · **Rama:** `chore/deploy-01` (base `main` `fabb083`, HEAD `820a910`)
**Spec:** `contratos/CONTRATO-DEPLOY-01.md` **v6** (aprobado por el humano el 2026-12-08), secciones
A, B, C, E y F
**Entregas:**
- DEV `6027756` + `49dec55` — `informes/DEV-DEPLOY-01-E1.md`
- TESTER `820a910` — `informes/TESTER-DEPLOY-01-E1.md`

## Resultado

**🟢 Cumple (vuelta 1).** Los 20 casos de la entrega 1 en el contrato v6 están en verde. F3 se
quitó en la v5. No hubo devoluciones.

Queda **NO VERIFICADO** solo lo que depende de AWS desplegado. El humano lo **aceptó** el
2026-12-08. A6 y A1–A3 en `comparador_dev` los verificó el LEAD después con la contraseña de
`postgres` que dio el humano (ver "Verificación de A6 y de `comparador_dev`").

Durante el ciclo, el contrato pasó de v4 a v6. La v5 quitó F3 a pedido del humano. La v6 aclaró B3
a raíz de una pregunta del TESTER (decisión 19). Ambas versiones las aprobó el humano y se
avisaron al TESTER y al DEV con el mismo texto.

## Cómo se verificó

- Todo con **Node 22.23.4 / npm 10.9.9**.
- `npm ci`, build y unitarias se repitieron en un **clon limpio de la rama, fuera de OneDrive**.
- Integración, lint y `sam validate` se ejecutaron en la carpeta del proyecto, contra
  `comparador_test`.

| Comando | Dónde | Resultado |
|---|---|---|
| `npm ci` | clon limpio | código 0 |
| `npm run build` | clon limpio | código 0 — "Build Succeeded" (SAM) y Vite "built in 241ms" |
| `npm run test` | proyecto y clon limpio | código 0 — 9 suites, **87/87** |
| `npm run test:integration` | proyecto (`comparador_test`) | código 0 — 10 suites, **108/108** (17 Sprint 0 + 68 HU-01 + 23 DEPLOY-01) |
| `npm run lint` | proyecto | código 0 — ESLint y "All matched files use Prettier code style!" |
| `sam validate --lint --template-file infra/template.yaml` | proyecto | código 0 — "is a valid SAM Template" |
| `npm audit --omit=dev --audit-level=high` | clon limpio | código 0 — 0 vulnerabilidades |

No hay pruebas `skip` ni `todo` en ninguna de las dos salidas.

## Propiedad de rutas

`git log fabb083..820a910 --name-only`:

| Commit | Rol | Archivos | ¿Dentro de sus rutas? |
|---|---|---|---|
| `6027756` | `[DEV]` | `.env.example`, `.npmrc`, `.nvmrc`, `api/**`, `db/setup-local.sql`, `infra/**`, `package.json`, `package-lock.json`, `scraper/**`, `shared/**`, `informes/DEV-DEPLOY-01-E1.md` | Sí (`.nvmrc` y `.npmrc` por la decisión 9) |
| `49dec55` | `[DEV]` | `informes/DEV-DEPLOY-01-E1.md` | Sí |
| `820a910` | `[TESTER]` | `tests/**`, `informes/TESTER-DEPLOY-01-E1.md` | Sí |
| `05d29f3`, `d3ac92f`, `475f8de`, `dc3eebe`, `492ea28` | LEAD | `encargos/**`, `contratos/CONTRATO-DEPLOY-01.md` | Sí |

**Sin hallazgos.** Todos los commits del DEV y del TESTER llevan su prefijo. Ninguno tocó las rutas
del otro.

## Casos del contrato

| Caso | Resultado | Evidencia |
|---|---|---|
| A1 API solo lee | 🟢 | `tests/integration/deploy01/usuariosBase.test.js` en `comparador_test`: `42501` en `INSERT`/`UPDATE`/`DELETE` |
| A2 Scraper escribe precios | 🟢 | Ídem: `SELECT`/`INSERT`/`UPDATE` funcionan; `DELETE` da `42501` |
| A3 Nadie más cambia el esquema | 🟢 | Ídem: `CREATE TABLE` da `42501` con los dos usuarios |
| A4 Cada proceso usa su usuario | 🟢 | `tests/integration/deploy01/usuarioPorProceso.test.js` con un PostgreSQL falso: `dev:api` → `DB_API_*`, `scrape:local` → `DB_SCRAPER_*`, `db:migrate`/`db:check` → `DB_*` |
| A5 Lo anterior sigue en verde | 🟢 | 85 pruebas de integración previas, dentro de las 108, y 22 unitarias previas, dentro de las 87; todo en código 0 |
| A6 Idempotente | 🟢 | El LEAD ejecutó `setup-local.sql` dos veces seguidas en `comparador_test` y dos en `comparador_dev`: las cuatro con código 0, sin errores y sin avisos de tablas faltantes (ver "Verificación de A6 y de `comparador_dev`") |
| B1 Sin contraseñas en la plantilla | 🟢 | `tests/unit/deploy01/plantillaSeguridad.test.js`; no hay `DbPassword` ni `DB_*PASSWORD` en `infra/template.yaml` |
| B2 Una credencial por función | 🟢 | `infra/template.yaml:144` (`/comparador/prod/db/api`), `:197` y `:229` (`/comparador/prod/db/scraper`), literales; prueba B2 |
| B3 Permiso mínimo (v6) | 🟢 | Salud `infra/template.yaml:148-151`; orquestador `:204-209` (su secreto + comercios con `!Sub`); scraper `:238-241`; prueba B3 según decisión 19 |
| B4 Formato del secreto | 🟢 | Revisión del LEAD (el TESTER no lee `.env.example`): `.env.example:23-27` documenta `{ "user": "...", "password": "..." }` |
| B5 Local no cambia | 🟢 | `usuarioPorProceso.test.js`: sin `DB_CREDENTIALS_PARAMETER` no llega ninguna petición al servidor local que hace de AWS |
| C1 Throttling | 🟢 | `infra/template.yaml:120-121`; prueba C1 (20/40) |
| C2 Concurrencia reservada | 🟢 | `infra/template.yaml:133-134`, `:186-187`, `:221-222`; prueba C2 (10/3/1) |
| C3 Cero = sin reserva | 🟢 | `!If [Reserva…, …, !Ref AWS::NoValue]` (`:134`, `:187`, `:222`); prueba C3 |
| C4 Sin caché | 🟢 | `api/src/handlers/health.js:5`, `:26`; `usuarioPorProceso.test.js` cuenta un `SELECT 1` por petición |
| C5 Límite del evento SQS | 🟢 | `infra/template.yaml:256-257` (`MaximumConcurrency` o `AWS::NoValue`); prueba C5 |
| C6 Valores válidos del scraper | 🟢 | `infra/template.yaml:51-57`: `Type: String` + `AllowedPattern: '^(0\|[2-9]\|[1-9][0-9]+)$'`; `plantillaSeguridad.test.js:291-315` (1 se rechaza; 0, 2, 3, 10 se admiten). Como el tipo es `String`, el `AllowedPattern` se aplica, lo que resuelve la duda del TESTER. El rechazo real lo hace CloudFormation al desplegar (ver NO VERIFICADO) |
| E1 `samconfig.toml` | 🟢 | `infra/samconfig.toml`: valores de la v4; `DbHost`, `CorsAllowedOrigin` y `ScrapingUserAgent` fuera, con su comentario; prueba E1 |
| E2 Sin secretos | 🟢 | Prueba E2 y búsqueda del LEAD: sin contraseñas, claves ni tokens |
| F1 `.nvmrc` | 🟢 | `.nvmrc` = `22.23.4`; `tests/unit/deploy01/versionNode.test.js` |
| F2 `engines` | 🟢 | `package.json:6-9`; ídem |

## Definition of Done del proyecto (`CLAUDE.md` §12)

| Punto | Resultado | Evidencia |
|---|---|---|
| Patrones de resiliencia en el código nuevo | 🟢 | `shared/src/dbCredentials.js`: si la carga del secreto falla, se descarta la promesa y la siguiente invocación reintenta; la lectura de SSM usa los reintentos por defecto del SDK v3. La DLQ y la `RedrivePolicy` del scraping siguen (`infra/template.yaml:161-175`, `:188`, `:292`) |
| Sin credenciales ni valores fijos | 🟢 | Búsqueda en el diff del DEV: sin URLs, contraseñas, ARN ni cuentas fijas. Los nombres `/comparador/prod/db/*` y `region = "us-east-1"` son literales porque así lo exigen el contrato (decisión 14, E1) y "Nombres que no se negocian" |
| Migraciones no bloqueantes | 🟢 | No hay migraciones nuevas. `setup-local.sql` solo crea o modifica roles y permisos (`GRANT`), sin `ALTER TABLE` ni índices |
| Tests y lint en verde | 🟢 | Tabla "Cómo se verificó" |

## Verificación de A6 y de `comparador_dev`

El 2026-12-08 el humano autorizó al LEAD a ejecutarlo y le dio la contraseña de `postgres`. Se usó
solo en `PGPASSWORD` durante el comando y no se escribió en ningún archivo. Las contraseñas de
`comparador_*` salieron del `.env`.

| Base | 1.ª vez | 2.ª vez |
|---|---|---|
| `comparador_test` | código 0 | código 0 |
| `comparador_dev` | código 0 | código 0 |

Permisos después de las dos ejecuciones (`has_table_privilege` y `has_schema_privilege`), iguales en
las dos bases:

| Usuario | Tabla | SELECT | INSERT | UPDATE | DELETE | CREATE en `public` |
|---|---|---|---|---|---|---|
| `comparador_api` | `comercio`, `publicacion` | sí | no | no | no | no |
| `comparador_scraper` | `comercio`, `publicacion` | sí | sí | sí | no | no |

Esto coincide con A1–A3. En `comparador_test`, además, las pruebas del TESTER ejecutaron las
sentencias y obtuvieron `42501`. En `comparador_dev` se comprobaron los permisos sin ejecutar
sentencias, para no tocar datos.

## Devoluciones

Ninguna.

## NO VERIFICADO (decisión del humano)

**Aceptado por el humano el 2026-12-08.**

1. **AWS desplegado:** lectura real del `SecureString` desde la Lambda; permisos IAM efectivos; que
   CloudFormation rechace `ScraperReservedConcurrency=1` al desplegar (C6); throttling y concurrencia
   aplicados. No hay cuenta todavía: es parte del despliegue autorizado aparte.

## Observaciones (no bloquean)

- **Comentarios viejos:** `.npmrc:1` todavía cita "caso F3", que se quitó en la v5. `infra/template.yaml:203` dice "solo
  sobre su propio parámetro" en el orquestador, que desde la v6 también lee comercios. Conviene
  corregirlos en la entrega 2.
- **Permiso sobre comercios:** el orquestador lo recibe con `SSMParameterReadPolicy` de SAM
  (`infra/template.yaml:208-209`, heredado de HU-01). Esa política da `GetParameter` y también
  `GetParameters`, `GetParametersByPath` y `DescribeParameters`, aunque solo sobre ese parámetro. La
  v6 lo admite. Si se quiere solo `ssm:GetParameter`, hace falta un contrato nuevo.
- **Deuda de seguridad:** `npm audit` vuelve a mostrar 3 avisos **solo de desarrollo**: `cross-spawn`
  7.0.0–7.1.0 (crítico), `ws` 8.0.0–8.22.2 (alto) y `minimatch` 11.0.6–11.0.9 (bajo). Son avisos
  publicados después de SEC-05. En producción (`--omit=dev`) hay 0. Queda fuera de DEPLOY-01; se
  propone un ítem propio.
- **`sam build` en OneDrive:** falló en la carpeta del proyecto por bloqueos de archivos. En el clon
  fuera de OneDrive funciona (ver memoria del entorno local).
