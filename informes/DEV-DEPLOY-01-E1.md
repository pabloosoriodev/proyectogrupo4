# Informe DEV — DEPLOY-01, entrega 1 (Seguridad y base)

**Rama:** `chore/deploy-01` · **Encargo:** `encargos/ENCARGO-DEV-DEPLOY-01-E1.md` · **Spec:**
`contratos/CONTRATO-DEPLOY-01.md` **v6** (secciones A, B, C con C5 y C6, E y F) · Sin push.
**Entorno:** Node **22.23.4** / npm **10.9.9** (de `nvm\installs\v22.23.4` en el PATH de cada comando).

## Resultado

SEC-01 y SEC-02 quedan cerrados en el código y en la plantilla actuales:
- cada componente usa su propio usuario de base;
- en AWS, cada función lee su credencial de un `SecureString`, sin contraseñas en la plantilla;
- la HTTP API tiene throttling y las funciones, concurrencia reservada parametrizada;
- `infra/samconfig.toml` no tiene secretos;
- Node 22 es obligatorio.

Nada de esta entrega toca AWS.

Durante la entrega pedí tres aclaraciones al LEAD, que resolvió el humano:
- **v3:** nombres de los secretos literales (decisión 14), y `MaximumConcurrency` del evento SQS con `ScraperReservedConcurrency` igual a 0 o ≥ 2 (decisión 15);
- **v4:** valores de `samconfig.toml` (decisiones 16 y 17);
- **v5:** se quita F3, y `engine-strict` se mantiene (decisión 18).

La **v6** (decisión 19, aclaración de B3) llegó después del commit `6027756`. La plantilla ya la
cumplía, sin cambios:
- salud: `ssm:GetParameter` solo sobre `/comparador/prod/db/api`;
- scraper: solo sobre `/comparador/prod/db/scraper`;
- orquestador: sobre `/comparador/prod/db/scraper` y el de comercios, que sigue con
  `!Sub '/comparador/${Entorno}/comercios'` (`SSMParameterReadPolicy` de HU-01);
- ninguna otra función tiene permiso sobre comercios.

## Qué cambió

| Archivo | Cambio | Casos |
|---|---|---|
| `shared/src/config.js` | `getApiDbConfig()` (`DB_API_*`) y `getScraperDbConfig()` (`DB_SCRAPER_*`); `getDbConfig()` sigue con `DB_USER`/`DB_PASSWORD` para `db:migrate` y `db:check`. `getDbConnectionConfig()` (sin credenciales) y `getDbCredentialsParameter()` (`DB_CREDENTIALS_PARAMETER`, vacía = ausente) | A4, B5 |
| `shared/src/dbCredentials.js` (nuevo) | `loadApiDbConfig()` / `loadScraperDbConfig()`: con `DB_CREDENTIALS_PARAMETER` leen el `SecureString` JSON `{ user, password }` y lo validan (`ConfigError` si no es JSON o le falta un campo); sin ella usan las variables locales y no llaman a AWS. `createPoolOnDemand()`: crea el pool en la primera invocación y lo reutiliza por contenedor; si la carga falla, la siguiente invocación reintenta | A4, B2, B4, B5 |
| `shared/src/parameterStore.js` (nuevo) | `readParameter(nombre)` con `GetParameter` y `WithDecryption`; el SDK se carga solo al usarse | B5 |
| `api/src/handlers/health.js` | Pool con el usuario de la API; sigue ejecutando `SELECT 1` en cada petición | A4, C4 |
| `scraper/src/handlers/orquestador.js`, `scraper.js` | Pool con el usuario del scraper | A4 |
| `scraper/src/local.js` | `scrape:local` usa el usuario del scraper (sigue validando la configuración antes de pedir webs) | A4 |
| `scraper/src/aws/parametros.js` | Delega en `shared` (misma interfaz `leerParametro`) | — |
| `infra/scripts/bundle-api.js` | `@aws-sdk/*` externo, como en `bundle-scraper.js` (lo trae `nodejs22.x`) | B2 |
| `db/setup-local.sql` | Crea `comparador_api` y `comparador_scraper` y actualiza las tres contraseñas (variables de psql `app_password`, `api_password`, `scraper_password`). En la base conectada (`-d`): `CONNECT`, `USAGE` en `public`, sin `CREATE`; `REVOKE ALL` y luego API = `SELECT`, scraper = `SELECT, INSERT, UPDATE` sobre `comercio` y `publicacion`. Se ejecuta después de `db:migrate`; si falta una tabla lo avisa | A1–A3, A6 |
| `infra/template.yaml` | Sin `DbUser`/`DbPassword` ni `DB_USER`/`DB_PASSWORD`. `DB_CREDENTIALS_PARAMETER` literal: `/comparador/prod/db/api` (salud) y `/comparador/prod/db/scraper` (orquestador y scraper), con una política `ssm:GetParameter` solo sobre ese ARN. `HttpApi.DefaultRouteSettings` con `ApiThrottlingRateLimit` (20) y `ApiThrottlingBurstLimit` (40). `HealthReservedConcurrency` (10), `ScraperReservedConcurrency` (3), `OrquestadorReservedConcurrency` (1) en `ReservedConcurrentExecutions` con condiciones `!If [... , AWS::NoValue]` para 0. Evento SQS con `ScalingConfig.MaximumConcurrency` = `ScraperReservedConcurrency`, omitido con 0. `ScraperReservedConcurrency` es `String` con `AllowedPattern ^(0\|[2-9]\|[1-9][0-9]+)$` (`AllowedPattern` solo existe para `String`) | B1–B3, C1–C3, C5, C6 |
| `infra/samconfig.toml` (nuevo) | `[prod.deploy.parameters]`: `comparador-prod`, `us-east-1`, `confirm_changeset`, `CAPABILITY_IAM`, `resolve_s3` y los valores de la v4. Los parámetros con `Default` están explícitos. `DbHost`, `CorsAllowedOrigin` y `ScrapingUserAgent` quedan fuera, con un comentario | E1, E2 |
| `.nvmrc` / `.npmrc` (nuevos) | `22.23.4` / `engine-strict=true` | F1, decisión 18 |
| `package.json` / `package-lock.json` | `engines` = `{ "node": "22.x", "npm": "10.x" }`; el lock solo actualiza ese campo (`npm install --package-lock-only`) | F2 |
| `.env.example` | `DB_API_USER`/`DB_API_PASSWORD`, `DB_SCRAPER_USER`/`DB_SCRAPER_PASSWORD` sin valores secretos, y `DB_CREDENTIALS_PARAMETER` documentada (solo AWS, formato JSON) | B4 |

**Variables de entorno nuevas (local):** `DB_API_USER`, `DB_API_PASSWORD`, `DB_SCRAPER_USER`,
`DB_SCRAPER_PASSWORD`. Añadidas al `.env` local (ignorado por git) con contraseñas aleatorias.
**En AWS:** `DB_CREDENTIALS_PARAMETER`. **Migraciones:** ninguna.

**Puede afectar al arnés de pruebas:**
- la API y el scraper ya no usan `DB_USER`/`DB_PASSWORD`, sino sus propias variables;
- los `getPool` de los handlers ahora devuelven una promesa;
- desaparece el parámetro `DbPassword`/`DbUser` de la plantilla.

## Base de datos

El humano autorizó la ejecución y dio la contraseña de `postgres` en la sesión. Yo ejecuté
`setup-local.sql` como `postgres` (con `PGPASSWORD` solo durante el comando) **dos veces** en
`comparador_dev` y en `comparador_test`:
- 1.ª ejecución: `CREATE ROLE` ×2, `ALTER ROLE` ×3, `GRANT`/`REVOKE`;
- 2.ª ejecución: solo `ALTER ROLE` ×3 y los mismos `GRANT`/`REVOKE`.

Las cuatro terminaron con código 0 y sin avisos de tablas faltantes (**A6**).

Comprobación en `comparador_test` (cada sentencia en `BEGIN … ROLLBACK`, sin dejar datos). En
`comparador_dev` solo se leyeron los permisos con `has_table_privilege`: son los mismos.

| Usuario | SELECT | INSERT | UPDATE | DELETE | CREATE TABLE |
|---|---|---|---|---|---|
| `comparador_api` | OK | 42501 | 42501 | 42501 | 42501 |
| `comparador_scraper` | OK | OK | OK | 42501 | 42501 |

Así se cumplen **A1, A2 y A3**. El `INSERT` con columna identity funciona sin permiso explícito
sobre la secuencia.

**A4 a mano:** el handler de salud responde `200 {"status":"ok","db":"ok"}` y `current_user` es
`comparador_api`.

## Verificación (Node 22.23.4 / npm 10.9.9, en la carpeta del proyecto)

| Comando | Resultado |
|---|---|
| `npm ci` | 0; `node_modules` 427 entradas. Informa 3 vulnerabilidades de **desarrollo** (ver pendientes) |
| `npm run build` | 0: `build:api`, `build:scraper`, `sam build` (`Build Succeeded`) y Vite; `node_modules` 427 después (intacto). `require("@aws-sdk/client-ssm")` queda externo en los tres paquetes |
| `npx eslint .` | 0 |
| `npx prettier --check .` | Mis archivos pasan. Avisa en 6 archivos de `tests/**` del TESTER sin commit; no los abrí (fuera de la E1, confirmado por el LEAD) |
| `npm run test` | 0; 4 suites, 22 pruebas |
| `npm run test:integration` (`DB_NAME=comparador_test`) | 0; 8 suites, 85 pruebas |
| `sam validate --lint --template-file infra/template.yaml` | 0; `is a valid SAM Template` |
| `npm audit --omit=dev` | `found 0 vulnerabilities` |

**Incidencia del build:** el primer `sam build` falló con
`[WinError 5] Acceso denegado: '.aws-sam\build\OrquestadorFunction'`. OneDrive había dejado como
solo lectura las carpetas generadas de `.aws-sam\build` (ignoradas por git). El humano apagó
OneDrive y yo quité el atributo de solo lectura de `.aws-sam`. Con eso el build pasó.

Las pruebas del TESTER se ejecutaron porque lo pide el encargo; no las leí.

## Pendiente o NO VERIFICADO

- **Plantilla en AWS:** NO VERIFICADA hasta el primer despliegue. Eso incluye:
  - las políticas `ssm:GetParameter`;
  - el descifrado del `SecureString` con la clave administrada `aws/ssm`;
  - `ScalingConfig` del evento SQS;
  - las condiciones con 0.
- **`samconfig.toml`:** no se ejecutó `sam deploy` (sin cuenta AWS). Queda sin probar el formato
  de lista de `parameter_overrides`, incluido `ScrapingScheduleExpression` entre comillas.
- **Lectura del `SecureString`:** el código de AWS (`DB_CREDENTIALS_PARAMETER`) solo se probó a
  mano sin AWS. Lo cubren las pruebas del TESTER si las tiene.
- **F3:** eliminado en la v5. Con Node 26 no se ejecutó nada.
- **`npm audit` de desarrollo:** 3 avisos nuevos publicados después de SEC-05: `cross-spawn`
  (crítica), `ws` (alta) y `minimatch` 11.0.6–11.0.9 (baja). Fuera de la E1 según el LEAD.
- **Contraseña de `postgres`:** quedó escrita en el historial de la sesión. Conviene cambiarla.
