# Veredicto — DEPLOY-01, entrega 2 (D, G, H)

**Fecha:** 2026-12-08 · **LEAD** · **Rama:** `feature/deploy-01-entrega-2` (sale de la entrega 1)
**Spec:** `contratos/CONTRATO-DEPLOY-01.md` **v3.2** (v3.1 aprobada el 2026-12-08; la decisión 20 de la v3.2 aprobada; las decisiones 21 a 23 pendientes)
**Entregas:**
- DEV `bef5bf2` — `informes/DEV-DEPLOY-01-E2.md`
- TESTER `45aeebe` — `informes/TESTER-DEPLOY-01-E2.md`

## Resultado

**🟢 Cumple (vuelta 1).** Todos los casos de la entrega 2 (D1–D13, G1–G8, H0–H6) están en verde, por
prueba o por revisión. No hubo devoluciones. Nada se desplegó ni se llamó a AWS real: lo que depende
de AWS queda **NO VERIFICADO** hasta el primer despliegue, que se autoriza aparte.

## Cómo se verificó

Todo con **Node v22.23.4 / npm 10.9.9** (antepuesto solo para estos comandos; no se cambió la versión
global) y **SAM CLI 1.174.1**, en la carpeta del proyecto, contra `comparador_test` (contenedor local).

| Comando | Resultado |
|---|---|
| `npm run lint` | código 0 |
| `npm run test` | código 0 — 9 suites, **82 pasan y 1 omitida** (F3, que solo corre con un Node fuera de `engines`) |
| `npm run test:integration` | código 0 — 16 suites, **257/257** |
| Total | **339 pasan**, como informa el TESTER; D9, que el TESTER dejó NO EJECUTADO por falta de `sam`, **sí corre** con SAM en el `PATH` |
| `sam validate --lint --template-file infra/template.yaml` | "is a valid SAM Template" |
| `npm audit --omit=dev` | 0 vulnerabilidades |

## Matriz de trazabilidad (contrato v3.2 → evidencia)

| Casos | Resultado | Evidencia |
|---|---|---|
| D1 Base RDS | 🟢 | `infra/template.yaml:148-163`: `AWS::RDS::DBInstance` con `DeletionPolicy`/`UpdateReplacePolicy: Snapshot` (`:149-150`), `EngineVersion` y `DBInstanceClass` por parámetro (`:154-155`), `AllocatedStorage: '20'` (`:157`), `ManageMasterUserPassword: true` (`:159`), `PubliclyAccessible: true` (`:160`), `StorageEncrypted: true` (`:161`), `BackupRetentionPeriod: 7` (`:162`) |
| D2 SSL obligatorio | 🟢 | `template.yaml:140-145` (`rds.force_ssl: '1'`) y `:270`, `:326`, `:354` (`DB_SSL: 'true'`) |
| D3 Red | 🟢 | `template.yaml:129` (`AWS::EC2::SecurityGroup` del RDS, puerto 5432) |
| D4 Host desde el stack | 🟢 | `template.yaml:267-268`, `:323-324`, `:351-352` (`!GetAtt Database.Endpoint.Address` / `.Port`) |
| D5 Bucket de la web | 🟢 | `template.yaml:168-183` (bucket con `PublicAccessBlockConfiguration`) y `:230` (política del bucket), solo con la condición `WebHabilitada` (`:116`) |
| D6 CDN | 🟢 | `template.yaml:184-227`: OAC, `PriceClass_100`, `redirect-to-https`, `DefaultRootObject: index.html`, errores 403 y 404 |
| D7 CORS | 🟢 | `template.yaml:274` (`CORS_ALLOWED_ORIGIN: !Ref CorsAllowedOrigin`) |
| D8 Salidas | 🟢 | `template.yaml:419-436` (`HttpApiUrl`, `DbEndpoint`, `WebUrl`, `WebBucketName`, `WebDistributionId`) |
| D9 Válida | 🟢 | `sam validate --lint`: "is a valid SAM Template" (ejecutado por el LEAD) |
| D10 Entorno | 🟢 | `template.yaml:73` (`Entorno`); parámetros de Parameter Store por entorno |
| D11 Web opcional | 🟢 | `template.yaml:33`, `:116`; `infra/samconfig.toml`: `HabilitarWeb=false` en `dev` y `true` en `prod` |
| D12 Protección de la base | 🟢 | `template.yaml:29` y `:163`; `samconfig.toml`: `DbDeletionProtection=false` en `dev` y `true` en `prod` |
| D13 Nombre de la base | 🟢 | `template.yaml:10`, `:156`, `:269`, `:325`, `:353`; `DbName=comparador_dev` y `comparador_prod` |
| E1 `samconfig.toml` (v3.1) | 🟢 | `HabilitarWeb` y `DbDeletionProtection` obligatorios y distintos por entorno |
| B3 (v3.1) | 🟢 | Ver el veredicto de la entrega 1 y las pruebas de la plantilla |
| G1–G8 `deploy:dev` / `deploy:prod` | 🟢 | `infra/scripts/deploy.js:13-19` (orden exacto de checks, `test:integration` solo en `prod`), `:44-50` (`sam deploy --config-env <entorno> --tags …`); pruebas en `tests/integration/deploy01/scriptsDeploy.test.js`, con `sam`, `aws`, `npm` y `git` falsos en un repo temporal |
| H0 `deploy:web` en `dev` | 🟢 | `infra/scripts/deploy-web.js:49-51` (bloqueo "el entorno … no tiene web", sin llamar a `aws`) |
| H1–H6 `deploy:web` en `prod` | 🟢 | `deploy-web.js:20-33` (`describe-stacks`), `:65` (build), `:78` (confirmación `s/N`), `:90-127` (`sync`, `cp` con `--cache-control`, `create-invalidation`, deteniéndose en el primer fallo) |
| Sin perfil de AWS fijo | 🟢 | `infra/scripts/deploy/comun.js:3-4`; ninguna aparición de `--profile` |
| Scripts en `package.json` | 🟢 | `package.json:30-32` (`deploy:dev`, `deploy:prod`, `deploy:web`) |

## Propiedad de rutas

Se revisó `git log e458e96..HEAD --name-only`:

| Commit | Prefijo | Archivos | Resultado |
|---|---|---|---|
| `bef5bf2` | `[DEV]` | `infra/samconfig.toml`, `infra/scripts/**`, `infra/template.yaml`, `package.json`, `informes/DEV-DEPLOY-01-E2.md` | 🟢 rutas del DEV |
| `1c40654` | `[LEAD]` | `contratos/CONTRATO-DEPLOY-01.md` | 🟢 ruta del LEAD |
| `45aeebe` | `[TESTER]` | `tests/**`, `informes/TESTER-DEPLOY-01-E2.md` | 🟢 rutas del TESTER |

Sin hallazgos.

## Preguntas del TESTER (respuestas del LEAD; decisión 23 del contrato, pendiente del humano)

1. **D2 y `DB_SSL`:** el valor **no cambia**. En AWS las funciones siguen recibiendo `DB_SSL='true'`; la
   entrega 3 (sección I) cambia **cómo se verifica** el certificado (con el bundle de CA de RDS), no
   el valor de la variable.
2. **G5 y comandos intermedios:** el contrato fija el **orden exacto** de checks y comandos (decisión
   10); no se admiten más comandos de `npm`, `sam` ni `aws` entre los checks y `sam deploy`. La
   prueba del TESTER es correcta.

## Observaciones

- **Entrega 3 pendiente (sección I del contrato):** hoy `shared/src/db.js` usa `ssl: true`, que verifica
  el certificado con las CA de Node; el certificado de RDS no está en ese almacén, así que la conexión
  real a RDS fallaría. Se resuelve con el bundle de CA de RDS (decisión 20, aprobada). **Bloquea el
  primer despliegue real.**
- La plantilla **no crea** los usuarios de base ni los parámetros `/comparador/{entorno}/db/api`,
  `/db/scraper`, `comercios` y `UMBRAL_SIMILITUD`: se crean a mano tras el primer despliegue.
- `deploy:web` asume que `aws cloudformation describe-stacks` responde JSON; con `output = text` el script
  se bloquea con un mensaje.

## NO VERIFICADO para decisión humana

1. **Todo lo que depende de AWS real:** RDS, CloudFront, la política del bucket, los permisos de SSM
   y el throttling funcionando; `sam deploy` real y `confirm_changeset`.
2. **Conexión TLS a RDS** (entrega 3, aún sin construir).
3. **`aws` real:** formato de salida de `describe-stacks` y rutas de `aws s3 sync` en Windows.
4. Las perfiles de AWS por entorno y las condiciones previas (VPC por defecto de `us-east-2`).

## Para cerrar

> **Superado:** ver «Cierre (2026-12-09)» al final. Este texto se conserva tal como se escribió al dictar el veredicto.

Entrega 2 lista. Sigue la entrega 3 (sección I: TLS a RDS con verificación). El primer despliegue
real queda bloqueado hasta que esa entrega esté en verde y el humano cumpla las condiciones previas
de AWS. No se hizo push ni merge.

## Cierre (2026-12-09)

- **Mergeado a `main`** con el PR #7.
- **La decisión 23** (las respuestas a las preguntas del TESTER de arriba) quedó **aprobada** por el humano el 2026-12-08, en la v3.3 del contrato (PR #11).
- **La entrega 3** (TLS a RDS con verificación del certificado) quedó construida y en verde (`VEREDICTO-DEPLOY-01-E3.md`, PR #17). Con eso, el NO VERIFICADO 2 queda comprobado en local. Contra RDS real sigue sin verificarse, como el resto del punto 1.
- **Los NO VERIFICADO 1, 3 y 4 quedan aceptados por el humano** (confirmado el 2026-12-09). Se verán en el primer despliegue a `dev`, que se autoriza aparte (`DEPLOY-PLAN.md`).
