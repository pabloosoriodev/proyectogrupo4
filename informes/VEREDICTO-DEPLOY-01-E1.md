# Veredicto — DEPLOY-01, entrega 1 (A, B, C, E, F)

**Fecha:** 2026-12-08 · **LEAD** · **Rama:** `feature/deploy-01-entrega-1` (sale de `feature/hu-02-agrupacion`)
**Spec:** `contratos/CONTRATO-DEPLOY-01.md` **v3** (aprobado por el humano el 2026-12-08)
**Entregas:**
- DEV `3ad159e` — `informes/DEV-DEPLOY-01-E1.md`
- TESTER `17e3c52` — `informes/TESTER-DEPLOY-01-E1.md`

## Resultado

**🟢 Cumple (vuelta 1).** Todos los casos de la entrega 1 están en verde, por
prueba (A1–A5, F1–F3 y las lecturas de la plantilla y del `samconfig.toml`) o por revisión (A6, B1–B4,
C1–C4, E1–E2). No hubo devoluciones. Con Node 22.23.4 y `sam` instalados se repitió el control en un
clon limpio (ver "Verificación con Node 22"). Quedan **tres aclaraciones del contrato** pendientes del
humano (ver "Preguntas del TESTER") y el despliegue real, fuera de esta unidad.

## Verificación con Node 22 (2026-12-08, tras instalar Node 22.23.4 y SAM CLI 1.174.1)

Se hizo un `git clone` limpio de la rama, fuera de OneDrive, con **Node v22.23.4 / npm 10.9.9**
(solo para esos comandos; no se cambió la versión global del humano):

| Comando | Resultado |
|---|---|
| `npm ci` | código 0 |
| `npm run lint` | código 0 |
| `npm run test` | código 0 — 8 suites, 56 pasan y 1 omitida (F3, que solo corre con un Node fuera de `engines`; verificada antes con Node 24) |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `npm run build` | código 0 — "Build Succeeded" (SAM) y Vite |
| `sam validate --lint --template-file infra/template.yaml` | "is a valid SAM Template" |
| `npm run test:integration` (`comparador_test`) | código 0 — 14 suites, **202/202** |

Esto también cierra, para la rama de HU-02 que está debajo de esta, los NO VERIFICADO de Node 22 y
`sam validate`.

## Cómo se verificó (primera pasada, Node 24)

- **Node v24.21.0 / npm 11**, no la 22.23.4 / 10 del proyecto: **NO VERIFICADO con Node 22**.
- Base de pruebas: contenedor `comparador-pg-test` (`postgres:16`, puerto 55432). El LEAD ejecutó
  `db/setup-local.sql` como `postgres` en `comparador_test` y `comparador_dev` (decisión 13).

| Comando | Resultado |
|---|---|
| `db/setup-local.sql` como `postgres`, dos veces (`comparador_test`, `comparador_dev`) | sin errores; roles `comparador_app`, `comparador_api` y `comparador_scraper` creados; la segunda ejecución no falla (A6) |
| `npm run lint` | código 0 |
| `npm run test` | código 0 — 8 suites, **57/57** |
| `npm run test:integration` | código 0 — 14 suites, **202/202** (57 + 202 = **259**, como informa el TESTER) |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| `git clone` limpio de la rama + `npm ci` con Node v24.21.0 / npm 11.19.0 | **falla con `EBADENGINE`** (`Required: {"node":"22.x","npm":"10.x"}`): es lo que pide F3 |
| `sam validate --lint` | no se pudo ejecutar: `sam` no está instalado |

## Matriz de trazabilidad (contrato v3 → evidencia)

| Casos | Resultado | Evidencia |
|---|---|---|
| A1–A4 usuarios y permisos | 🟢 | `tests/integration/deploy01/usuariosBase.test.js` en verde contra `comparador_test` con los roles reales |
| A5 todo en verde | 🟢 | 57/57 unitarias y 202/202 de integración |
| A6 idempotente | 🟢 | `setup-local.sql` ejecutado dos veces por el LEAD, sin errores |
| B1 sin contraseñas en la plantilla | 🟢 revisión | `grep` de `DB_PASSWORD`, `DB_API_PASSWORD`, `DB_SCRAPER_PASSWORD` y `DbPassword` en `infra/template.yaml`: sin resultados |
| B2 una credencial por función | 🟢 revisión | `infra/template.yaml:134` (`/comparador/${Entorno}/db/api`, salud), `:189` (`/db/scraper`, orquestador) y `:217` (`/db/scraper`, scraper) |
| B3 permiso mínimo | 🟢 revisión con una aclaración | `template.yaml:137-138`, `:193-196`, `:230-234`: cada función lee su parámetro de credenciales; el orquestador lee además `comercios` y el scraper `UMBRAL_SIMILITUD`. Ninguna puede leer las credenciales de otra. Ver pregunta 1 |
| B4 formato del secreto | 🟢 revisión | `.env.example:22` (`{ "user": "comparador_api", "password": "<contraseña>" }`) y `shared/src/credenciales.js:2` |
| B5 local no cambia | 🟢 | `shared/src/config.js:71`, `shared/src/credenciales.js:62`: sin `DB_CREDENTIALS_PARAMETER` se usan las variables locales; las pruebas de integración corren sin llamar a AWS |
| C1 throttling | 🟢 revisión | `template.yaml:36-43` (defaults 20 y 40) y `:111-112` (`DefaultRouteSettings`) |
| C2 concurrencia reservada | 🟢 revisión | `template.yaml:44-55` (defaults 10, 3, 1) y `:124`, `:173`, `:208` |
| C3 cero = sin reserva | 🟢 revisión | `template.yaml:99-104` (condiciones) y `:125`, `:177`, `:209` con `AWS::NoValue` |
| C4 sin caché | 🟢 revisión | `api/src/handlers/health.js:5` (`SELECT 1` en cada petición) |
| E1 `samconfig.toml` | 🟢 con una aclaración | `infra/samconfig.toml`: `dev` (`comparador-dev`, `us-east-2`) y `prod` (`comparador-prod`, `us-east-1`), `confirm_changeset`, `CAPABILITY_IAM`, `resolve_s3`. `HabilitarWeb` y `DbDeletionProtection` llegan con la entrega 2. Ver pregunta 2 |
| E2 sin secretos | 🟢 revisión | Lectura completa de `infra/samconfig.toml`: ninguna contraseña, clave ni token |
| F1 `.nvmrc` | 🟢 | `.nvmrc` = `22.23.4` |
| F2 `engines` | 🟢 | `package.json:6-9` (`node: 22.x`, `npm: 10.x`) |
| F3 obligatoria | 🟢 | `.npmrc` con `engine-strict=true`; `npm ci` en un clon limpio con Node 24 falla con `EBADENGINE` |

## Propiedad de rutas

Se revisó `git log 1e9a17e..HEAD --name-only`:

| Commit | Prefijo | Archivos | Resultado |
|---|---|---|---|
| `3ad159e` | `[DEV]` | `.env.example`, `.npmrc`, `.nvmrc`, `api/**`, `db/setup-local.sql`, `infra/**`, `package.json`, `package-lock.json`, `scraper/**`, `shared/**`, `informes/DEV-DEPLOY-01-E1.md` | 🟢 rutas del DEV (`.nvmrc` y `.npmrc` por la decisión 9) |
| `17e3c52` | `[TESTER]` | `tests/**`, `informes/TESTER-DEPLOY-01-E1.md` | 🟢 rutas del TESTER |

Sin hallazgos.

## Preguntas del TESTER (decisión del humano)

1. **B3, "solo sobre su propio parámetro".** Al pie de la letra choca con la regla aprobada de HU-02
   (U3: el scraper también lee `UMBRAL_SIMILITUD`) y con la de HU-01 (el orquestador lee `comercios`).
   Lectura propuesta por el LEAD, que coincide con la que ya implementó el DEV y verificó el TESTER:
   **cada función puede leer su parámetro de credenciales y los de configuración que necesita; ninguna
   puede leer las credenciales de otra ni usar comodines.**
2. **E1 en la entrega 1.** `HabilitarWeb` y `DbDeletionProtection` (D11 y D12) pertenecen a la
   entrega 2; ahí pasan a ser obligatorios y distintos por entorno (`false` en `dev`, `true` en `prod`).
3. **A5, cantidades.** El contrato dice 85 pruebas de integración y 22 unitarias; hoy hay 202 y 57.
   La verificación es «todo en verde», no el número.

Estas tres se recogerían en una **v3.1** del contrato (aclaraciones, sin cambio de comportamiento).

## Observaciones

- `infra/samconfig.toml` deja `DbHost=completar-con-el-host-de-rds` y `CorsAllowedOrigin=http://localhost:5173`
  como marcadores: hay que sustituirlos en la entrega 2 y en el segundo despliegue.
- Las contraseñas locales de `comparador_api` y `comparador_scraper` quedaron en el `.env` del
  humano (ignorado por git).

## NO VERIFICADO para decisión humana

Ninguno propio de la entrega 1. Queda fuera de esta unidad el **despliegue real a AWS**
(`DEPLOY-PLAN.md`), que se autoriza aparte.

## Para cerrar

> **Superado:** ver «Cierre (2026-12-09)» al final. Este texto se conserva tal como se escribió al dictar el veredicto.

Entrega 1 lista. La entrega 2 (D, G, H: RDS, S3, CloudFront y `deploy:dev`/`deploy:prod`) empieza
con el humano aceptando este veredicto y los NO VERIFICADO. No se hizo push ni merge.

## Cierre (2026-12-09)

- **Mergeado a `main`** con el PR #7 (entregas 1 y 2).
- **Las tres preguntas del TESTER** (B3, E1 y A5) quedaron en la **v3.1** del contrato. Son aclaraciones sin cambio de comportamiento, aprobadas por el humano el 2026-12-08 (ver el changelog de `contratos/CONTRATO-DEPLOY-01.md`).
- El humano aceptó este veredicto, y la entrega 2 se construyó y aprobó (`VEREDICTO-DEPLOY-01-E2.md`).
