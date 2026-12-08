# Informe DEV — DEPLOY-01, entrega 1 (secciones A, B, C, E, F)

**Contrato:** `contratos/CONTRATO-DEPLOY-01.md` v3 · **Rama:** `feature/deploy-01-entrega-1` (sale de `feature/hu-02-agrupacion`) · **Fecha:** 2026-12-08
**Estado:** código, plantilla y configuración entregados. **No se ejecutó nada contra PostgreSQL ni contra AWS.** `sam` no está instalado.

## Qué se creó o cambió

| Ruta | Qué hace | Caso |
|---|---|---|
| `db/setup-local.sql` | Crea `comparador_api` (solo `SELECT`) y `comparador_scraper` (`SELECT`, `INSERT`, `UPDATE`) con contraseñas por variables de `psql` (`api_password`, `scraper_password`; `app_password` como antes). Quita `CREATE` en el esquema `public` a todos salvo al dueño, parte de cero con `REVOKE` y fija privilegios por defecto para las tablas que cree `comparador_app`. Idempotente | A1, A2, A3, A6 |
| `shared/src/config.js` | `getDbConfig(componente)`: `'app'` (por defecto: `DB_USER`/`DB_PASSWORD`, sigue usándolo `db:migrate` y `db:check`), `'api'` (`DB_API_*`), `'scraper'` (`DB_SCRAPER_*`). Nuevos `getDbConnectionConfig` y `getDbCredentialsParameterName` | A4 |
| `shared/src/credenciales.js` | `resolveDbConfig(componente)`: con `DB_CREDENTIALS_PARAMETER` lee el `SecureString` JSON `{ user, password }` de Parameter Store (una lectura por contenedor; un fallo no se guarda); sin ella usa las variables locales y **nunca** llama a AWS. Los mensajes de error no incluyen el secreto. Aloja también `leerParametro` | B2, B5 |
| `api/src/handlers/health.js` | El pool se crea con `resolveDbConfig('api')`; la salud sigue ejecutando `SELECT 1` en cada petición, sin caché. Si no se pueden leer las credenciales responde 503 como cualquier fallo de base | A4, B5, C4 |
| `scraper/src/handlers/orquestador.js`, `scraper/src/handlers/scraper.js`, `scraper/src/local.js` | Usan el usuario del scraper (`resolveDbConfig('scraper')` en AWS; `getDbConfig('scraper')` en local) | A4, B2 |
| `scraper/src/aws/parametros.js` | Reexporta `leerParametro` de `shared` (una sola implementación) | — |
| `infra/scripts/bundle-api.js` | `@aws-sdk/*` como externo (lo trae el runtime de Lambda), igual que el scraper | — |
| `infra/template.yaml` | Sin `DbUser` ni `DbPassword`; sin contraseñas en `Environment`. Cada función recibe `DB_CREDENTIALS_PARAMETER`: `/comparador/${Entorno}/db/api` (salud) y `/comparador/${Entorno}/db/scraper` (scraper y orquestador), y una `SSMParameterReadPolicy` solo sobre su propio parámetro (más el de `comercios` y el de `UMBRAL_SIMILITUD`, que ya tenían). Parámetros `ApiThrottlingRateLimit` (20), `ApiThrottlingBurstLimit` (40), `HealthReservedConcurrency` (10), `ScraperReservedConcurrency` (3), `OrquestadorReservedConcurrency` (1), aplicados a `HttpApi.DefaultRouteSettings` y a `ReservedConcurrentExecutions`; con `0` una condición usa `AWS::NoValue` | B1–B3, C1–C3 |
| `infra/samconfig.toml` | Entornos `dev` (`comparador-dev`, `us-east-2`) y `prod` (`comparador-prod`, `us-east-1`), con `confirm_changeset = true`, `capabilities = "CAPABILITY_IAM"`, `resolve_s3 = true` y `parameter_overrides` con **todos** los parámetros que existen hoy en la plantilla. Sin secretos | E1, E2 |
| `.env.example` | `DB_API_*`, `DB_SCRAPER_*` y `DB_CREDENTIALS_PARAMETER` (comentada, solo AWS), y el formato JSON del secreto | A4, B4 |
| `.nvmrc`, `.npmrc`, `package.json`, `package-lock.json` | `22.23.4`; `engine-strict=true`; `"engines": { "node": "22.x", "npm": "10.x" }` (también en el registro raíz del lock) | F1–F3 |

Sin dependencias nuevas. La agrupación y las pruebas de HU-02 no se tocaron.

## Cómo usarlo (acción del humano)

1. Poner en `.env` las variables nuevas (`DB_API_PASSWORD`, `DB_SCRAPER_PASSWORD` y los usuarios).
2. Ejecutar `setup-local.sql` como `postgres`, una vez por base:
   ```
   psql -U postgres -h localhost -p 5432 -v app_password=... -v api_password=... -v scraper_password=... -f db/setup-local.sql
   psql -U postgres -h localhost -p 5432 -v app_password=... -v api_password=... -v scraper_password=... -v db_name=comparador_test -f db/setup-local.sql
   ```
3. **Volver a ejecutarlo después de la primera migración de cada base**: así `comparador_api` y `comparador_scraper` pierden el acceso a `pgmigrations`, que se crea en ese momento y los privilegios por defecto les habrían dado.

## Decisiones de implementación que el contrato no fijaba (revisar)

- **`db_name` opcional** en `setup-local.sql` (por defecto `comparador_dev`) para poder preparar `comparador_test` con el mismo archivo. Sin ese parámetro el comportamiento anterior no cambia.
- **Privilegios por defecto** (`ALTER DEFAULT PRIVILEGES FOR ROLE comparador_app`): así las tablas de migraciones futuras (p. ej. `producto_grupo` de HU-02, que el scraper necesita) quedan con los permisos del contrato sin editar el script. Consecuencia: `UPDATE` también sobre esas tablas, nunca `DELETE`.
- **Se quitó el parámetro `DbUser`**, además de `DbPassword`: el usuario ahora vive en el secreto. `DbHost` y `DbPort` siguen como parámetros (los reemplaza la entrega 2, D4).
- **`Entorno` sin `AllowedValues`**: es D10, de la entrega 2.
- **Valores de `samconfig.toml` que no venían del plan**: `DbHost=completar-con-el-host-de-rds` (aún no hay RDS en el stack; hay que sustituirlo antes de desplegar), `CorsAllowedOrigin=http://localhost:5173` en los dos entornos (la URL de CloudFront no existe hasta el segundo paso), `FunctionTimeoutSeconds=10`, `FunctionMemorySize=256`, `ScrapingUserAgent=ComparadorPreciosBot/0.1` (sin URL de contacto), `OrquestadorFunctionTimeoutSeconds=60`, `ScraperFunctionTimeoutSeconds=300`, `ScrapingQueueVisibilityTimeoutSeconds=1800`, `DbConnectTimeoutMs=3000`. El humano debería confirmarlos antes del primer despliegue.
- **`parameter_overrides` como una sola cadena** `Clave=valor ...` (formato de `sam deploy --guided`); `ScrapingScheduleExpression` va entre comillas por sus espacios.
- **`SSMParameterReadPolicy`** (plantilla de SAM) concede lectura sobre ese parámetro (incluye `ssm:GetParameter`, `GetParameters`, `GetParametersByPath` y `DescribeParameters`); no escribe.

## Comandos ejecutados (Node v24.21.0 / npm 11.19.0)

> El contrato exige Node 22.23.4 / npm 10. La terminal tiene **Node v24.21.0 y npm 11.19.0** y no pude cambiar de versión: nada se verificó con la versión exigida.

| Comando | Resultado |
|---|---|
| `npm run lint` | Mis rutas pasan ESLint y Prettier. `prettier --check .` marca además `tests/helpers/baseHu01.js`, `scrapeLocal.js` y `tomlMinimo.js` (archivos sin commit del TESTER; no los toqué) |
| `npm run build:api` y `npm run build:scraper` | OK |
| `npm ci --dry-run` | **Falla con `EBADENGINE`** (requerido `node 22.x / npm 10.x`, actual `v24.21.0 / 11.19.0`): F3 se comporta como pide el contrato |
| Script ad hoc (fuera del repo) sobre `resolveDbConfig` con lector falso | Local: usa las variables de cada componente y no llama al lector; falta una variable → error que la nombra; con `DB_CREDENTIALS_PARAMETER`: una sola lectura por contenedor, JSON inválido o incompleto → error sin el contenido, un fallo de lectura no se cachea |
| Script ad hoc que lee la plantilla con las etiquetas de CloudFormation | Sin `DB_PASSWORD`, `DB_USER`, `DbUser` ni `DbPassword`; cada función con su `DB_CREDENTIALS_PARAMETER` y su política; `HttpApi` con los límites; las tres funciones con `If`/`AWS::NoValue`; los parámetros de la plantilla y los de `parameter_overrides` coinciden exactamente en `dev` y en `prod` |

## NO VERIFICADO

- **`db/setup-local.sql` no se ejecutó** (lo ejecuta el LEAD como `postgres`, decisión 13): A1, A2, A3, A6 y la regla de `pgmigrations` sin probar. Riesgos a mirar: que `\connect :db_name` reutilice la contraseña de `postgres`, y que los permisos por defecto lleguen a las tablas creadas después.
- **A4 y A5** (API y scraper con los usuarios nuevos, 85 + 22 pruebas): sin ejecutar. No hay `.env` ni base. Las pruebas de HU-01 y las de integración existentes habrán que adaptarlas a A4 (es del TESTER).
- **`sam validate --lint`**: `sam` no está en el `PATH`. La plantilla solo se revisó con un script que lee el YAML.
- **B y C en AWS**: nada se desplegó; las políticas, el throttling y la concurrencia reservada no se vieron funcionar.
- **Lectura real de Parameter Store** (`leerParametro` con `@aws-sdk/client-ssm`): probada solo con un lector falso.
- **F3 con Node 26 / npm 12**: solo se comprobó con Node 24 / npm 11 (mismo `EBADENGINE`). No se ejecutó `npm ci` completo.
- Node 22.23.4: no verificado.
