# Informe DEV — DEPLOY-01, entrega 2 (secciones D, G y H)

**Contrato:** `contratos/CONTRATO-DEPLOY-01.md` **v3.1** · **Rama:** `feature/deploy-01-entrega-2` (sale de `feature/deploy-01-entrega-1`) · **Fecha:** 2026-12-08
**Estado:** plantilla, `samconfig.toml` y scripts entregados. **Nada se ejecutó contra AWS.** La entrega 1 no se cambió salvo lo que pide D.

## Qué se creó o cambió

| Ruta | Qué hace | Caso |
|---|---|---|
| `infra/template.yaml` | **RDS:** `AWS::RDS::DBInstance` `Database` (`postgres`, `DbEngineVersion`, `DbInstanceClass`, `DbName`, `AllocatedStorage: 20`, `PubliclyAccessible`, `StorageEncrypted`, `BackupRetentionPeriod: 7`, `DeletionProtection: !Ref DbDeletionProtection`, `ManageMasterUserPassword: true`, `DeletionPolicy` y `UpdateReplacePolicy: Snapshot`), `DbParameterGroup` (`postgres16`, `rds.force_ssl: '1'`) y `DbSecurityGroup` (solo TCP 5432). `DB_HOST` y `DB_PORT` salen de `!GetAtt Database.Endpoint.*`; `DB_SSL` es `'true'`. **Web (solo con `HabilitarWeb`):** bucket (bloqueo público completo, cifrado AES256), `OriginAccessControl`, distribución (redirect a HTTPS, `index.html` raíz, 403 y 404 → `/index.html` con 200, `PriceClass_100`) y política del bucket (`s3:GetObject` solo a CloudFront con `aws:SourceArn`). **Salidas:** `HttpApiUrl`, `DbEndpoint`, y `WebUrl`, `WebBucketName`, `WebDistributionId` con la condición. `Entorno` solo admite `dev` y `prod` | D1–D6, D8, D10–D13 |
| `infra/samconfig.toml` | Quita `DbHost`, `DbPort` y `DbSsl` y agrega `DbInstanceClass`, `DbEngineVersion`, `DbMasterUsername`, `DbDeletionProtection` y `HabilitarWeb`. `dev`: `false` y `false`, `DbName=comparador_dev`; `prod`: `true` y `true`, `DbName=comparador_prod` | E1 (v3.1) |
| `infra/scripts/deploy.js` | `npm run deploy:dev` y `deploy:prod`: gates, checks en orden y `sam deploy` | G1–G8 |
| `infra/scripts/deploy-web.js` | `npm run deploy:web`: bloqueos, lectura de las salidas del stack, build de la web, `version.json`, confirmación y subida en orden | H0–H6 |
| `infra/scripts/deploy/comun.js` | Gates, ejecución de comandos externos (compatible con Windows), pregunta y manejo de `DEPLOY BLOQUEADO: ` | G, H |
| `package.json` | Scripts `deploy:dev`, `deploy:prod`, `deploy:web` | — |

Sin dependencias nuevas. Los scripts son Node, **no fijan perfil de AWS** y no contienen secretos.

## Cómo funcionan los scripts (resumen)

- Bloqueo = código 1 y una línea en `stderr` que empieza con `DEPLOY BLOQUEADO: `; nunca se llega a `sam deploy` ni a `aws`. Orden: rama `main` (solo prod), cambios sin commit, etiqueta `vX.Y.Z` en `HEAD` (solo prod), Node `v22.23.4`.
- G5: `npm ci`, `npm run lint`, `npm run test`, `npm run test:integration` (**solo prod**), `npm audit --omit=dev --audit-level=high`, `sam validate --lint --template-file infra/template.yaml`, `npm run build`. El primero que falla detiene todo y se nombra en el bloqueo.
- G7: `sam deploy --config-file infra/samconfig.toml --config-env <entorno> --tags commit=<SHA> version=<etiqueta>` (prod) o `... entorno=dev` (dev). El código de salida es el de `sam`.
- `deploy:web`: `aws cloudformation describe-stacks --stack-name comparador-prod --region us-east-1`; compila con `VITE_API_URL` = `HttpApiUrl`; escribe `web/dist/version.json`; pregunta `¿Subir la web <etiqueta> a <bucket>? (s/N)` (solo `s` sube); luego `s3 sync`, `s3 cp` de `index.html` y `version.json`, y `create-invalidation`, deteniéndose en el primer fallo.

## Preguntas / decisiones que el contrato no fijaba (revisar)

1. **Cómo se elige el entorno en `deploy:web` (H0).** El contrato habla de "`npm run deploy:web` con el entorno `dev`" sin decir cómo se indica. Implementé un argumento: `npm run deploy:web -- dev` (sin argumento = `prod`). **LEAD: confirmar** o indicar otra vía.
2. **`CORS_ALLOWED_ORIGIN`.** Lo dejé **siempre** desde el parámetro `CorsAllowedOrigin` (D7 literal; el despliegue de `prod` sigue siendo en dos pasos). No lo calculo desde la distribución aunque `HabilitarWeb` sea `true`.
3. **Parámetro nuevo `DbMasterUsername`** (por defecto `comparador_admin`): `ManageMasterUserPassword` exige `MasterUsername` y no quise dejarlo fijo en el recurso. No está en la lista de nombres del contrato.
4. **`DbEngineVersion` por defecto `16`** (RDS elige la versión menor vigente) en lugar de una `16.x` concreta que podría dejar de existir. `samconfig.toml` también usa `16`.
5. **Se quitó `DbSsl`**: el SSL es obligatorio (`rds.force_ssl` y `DB_SSL: 'true'`).
6. **Nombres de recursos con el entorno:** instancia `comparador-${Entorno}`; bucket `comparador-${Entorno}-web-${AWS::AccountId}-${AWS::Region}` (el nombre de un bucket es global).
7. **Riesgo para el primer despliegue (no cambié código):** `shared/src/db.js` conecta con `ssl: true`, que verifica el certificado. El certificado de RDS lo firma una CA de Amazon que Node **no** trae, así que la conexión puede fallar con "self-signed certificate in certificate chain". Probablemente haga falta el paquete de CA de RDS en las Lambdas y en las migraciones. Lo dejo escrito como pregunta al LEAD; es una decisión de ADR-0003, no de esta unidad.
8. **Los usuarios de la aplicación** (`comparador_app`, `comparador_api`, `comparador_scraper`) y los `SecureString` `/comparador/{entorno}/db/api` y `/db/scraper`, `comercios` y `UMBRAL_SIMILITUD` **no los crea la plantilla**: hay que crearlos aparte tras el primer despliegue (el usuario administrador lo genera RDS en Secrets Manager).

## Comandos ejecutados (**Node v22.23.4 / npm 10.9.9**)

> La terminal arranca con Node v24.21.0 / npm 11.19.0; para estos comandos antepuse `C:\Users\USER\AppData\Local\nvm\v22.23.4` al `PATH`. Los bloqueos G4 se comprobaron además con v24.21.0.

| Comando | Resultado |
|---|---|
| `sam.cmd validate --lint --template-file infra/template.yaml` | **OK** ("is a valid SAM Template") |
| `npm run lint` (ESLint + Prettier) | OK |
| `npm run build` (incluye `sam build` y el build de la web) | OK |
| `npm ci --dry-run` | OK con Node 22 / npm 10 (con Node 24 / npm 11 falla con `EBADENGINE`, como pide F3) |
| Scripts con `npm`, `sam` y `aws` falsos en un repo git temporal (fuera del repo del proyecto) | `deploy:prod` correcto: 7 checks en orden y `sam deploy ... --tags commit=<SHA> version=v1.2.3`, código 0. `deploy:dev` desde otra rama y sin etiqueta: 6 checks (sin integración) y `... entorno=dev`. Bloqueos con código 1 y `DEPLOY BLOQUEADO: …` para rama ≠ main (prod), cambios sin commit, sin etiqueta (prod), Node 24 y un check que falla (se detiene y no sigue). `deploy:web`: `dev` bloqueado sin llamar a `aws`; respuesta `N` no sube nada y termina con 0; `s` ejecuta `describe-stacks`, build, `sync`, dos `cp` e invalidación en orden; un `cp` que falla detiene la subida con código 1 |

## NO VERIFICADO

- **Nada se desplegó ni se llamó a AWS real.** La plantilla pasa `sam validate --lint`, pero RDS, CloudFront, la política del bucket, los permisos de SSM y el throttling no se vieron funcionar.
- **Conexión TLS a RDS** (punto 7): sin probar.
- **`sam deploy` real y `confirm_changeset`**: los scripts solo se probaron con un `sam` falso.
- **`aws` real:** la salida de `describe-stacks` se asume JSON (formato por defecto); si el perfil del humano tiene `output = text`, el script se bloquea con un mensaje. Sin probar con el CLI real.
- **Rutas de `aws s3 sync` en Windows con comillas de la shell:** probado con `aws.cmd` falso, no con el CLI real.
- Las pruebas del TESTER no se leyeron ni se ejecutaron.
