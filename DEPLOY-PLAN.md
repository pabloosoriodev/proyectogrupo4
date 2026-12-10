# Deploy Plan — Comparador de precios entre comercios/supermercados

Fecha: 2026-11-26
Estado: DISEÑADO — plan aprobado por el humano el 2026-11-26. **Enmendado el 2026-12-08** (CAMBIO-02: entorno `dev` en AWS; ver `docs/cambios/CAMBIO-02-entorno-dev-aws.md`). **Enmendado el 2026-12-09** (CAMBIO-03: estado real del repo, gates y perfil del primer despliegue a `dev`; ver `docs/cambios/CAMBIO-03-primer-despliegue-dev.md` y "Enmienda 2026-12-09")

## Resumen del proyecto

- **Monorepo** con npm workspaces (`api`, `scraper`, `shared`, `web`) más `infra/` (AWS SAM) y
  `db/` (node-pg-migrate). Node.js 22 (`nodejs22.x`), CommonJS en el backend.
- **Web:** SPA React + Vite (`web/dist`). **API:** `GET /v1/health` en Lambda + HTTP API.
- **Scraping diario (HU-01):** EventBridge Scheduler → Lambda orquestadora → cola SQS → Lambda
  scraper → PostgreSQL, con una DLQ.
- **Base de datos:** PostgreSQL 16 en local; RDS PostgreSQL en AWS (ADR-0002).
- **Decidido por ADRs:** AWS serverless (0001), RDS público endurecido sin VPC (0003), S3 +
  CloudFront para la web (0008), SAM (0009) y Parameter Store (0010).
- **No existe todavía:** cuenta ni credenciales de AWS (no hay `~/.aws`), CI de ningún tipo,
  `samconfig.toml`, y en la plantilla ni RDS ni bucket ni CloudFront.
- **No hay paquetes publicados** (npm u otros): todo lo desplegable es un servicio propio.

Decisiones del humano (2026-11-26): **despliegue manual desde su máquina**, **sin dominio propio** (URL de CloudFront). ~~Solo entorno `prod`~~: **reemplazado el 2026-12-08** por dos entornos en AWS, **`dev`** en **`us-east-2`** y **`prod`** en **`us-east-1`** (misma cuenta, stacks separados; ver "Entorno `dev`").

## Sistema de deployment propuesto

### Build

Desde un checkout limpio del commit de `main` que se va a desplegar, con **Node 22.23.4 / npm
10.9.9**:

1. `npm ci` instala exactamente lo que dice `package-lock.json`.
2. `npm run build` ejecuta:
   - `build:api` y `build:scraper` (esbuild): un archivo por Lambda, con `shared/`, `pg` y `dotenv`
     dentro;
   - `sam build` sobre `infra/template.yaml`;
   - `vite build` de la web, que genera `web/dist`.

**La URL de la API se mete en la web al compilar** (`VITE_API_URL`). Por eso el primer despliegue
es en dos pasos (ver "Estrategia de release").

**Determinismo:** lockfile fijo y versión de Node fija. Se propone añadir `.nvmrc` y `engines` en
`package.json` (ruta del DEV) para que no se pueda construir con otra versión. En el Sprint 0 eso
ya rompió el build.

### Artifact

Se despliegan tres cosas, todas ligadas a un commit:

| Artefacto | Qué es | Cómo se versiona |
|---|---|---|
| Paquetes de las Lambdas | `.aws-sam/build/*` (archivos `.js` empaquetados), subidos por `sam deploy` a un bucket de artefactos de SAM | Etiqueta del stack `commit=<SHA>` y etiqueta git `vX.Y.Z` en `main` |
| Infraestructura | Changeset de CloudFormation del stack `comparador-prod` | El mismo commit |
| Web | Contenido de `web/dist` en el bucket de la web | Un archivo `version.json` con el SHA junto a `index.html` |

Regla para **`prod`**: **solo se despliega un commit de `main` con etiqueta `vX.Y.Z`**, nunca una rama de trabajo ni un árbol con cambios sin commit. Para **`dev`** se admite una rama de trabajo y no hace falta etiqueta, pero sigue exigiéndose un árbol **sin cambios sin commit**.

### Config & Secrets

| Dato | Tipo | Dónde vive |
|---|---|---|
| Comercios, búsquedas y `maxResultadosPorBusqueda` | Config | Parameter Store `String` `/comparador/prod/comercios` (ADR-0010) |
| Credenciales de la base, **un usuario por componente** (API de solo lectura, scraper con escritura, migraciones) | **Secreto** | Parameter Store `SecureString` `/comparador/prod/db/<componente>`. Cada Lambda lee **solo la suya** al arrancar (**SEC-01**) |
| Contraseña maestra de RDS | **Secreto** | La genera RDS y la guarda en Secrets Manager (`ManageMasterUserPassword`). Solo se usa para crear los usuarios |
| Horario, intentos, timeouts, User-Agent, límites, `CORS_ALLOWED_ORIGIN` | Config | Parámetros de la plantilla, guardados en `samconfig.toml` (sin secretos) |
| `VITE_API_URL` | Config pública | Variable al compilar la web |

- **Ningún secreto** va en el repositorio, en `samconfig.toml`, en variables de entorno de las
  Lambdas ni en los logs.
- Tus claves personales de AWS solo viven en `~/.aws` de tu máquina (`aws configure`) y nunca pasan
  por el chat.

### Infraestructura

**AWS `us-east-1`, un solo stack SAM `comparador-prod`.** Ya está en la plantilla:
- HTTP API y Lambda de salud;
- Scheduler 06:00 en `America/Lima`;
- cola SQS, DLQ de 14 días;
- Lambdas orquestadora y scraper.

**Falta añadir** (lo hace el DEV, ver "Autorizaciones pendientes"):

- **RDS PostgreSQL 16**, clase del free tier (`db.t4g.micro`), 20 GB.
  - `PubliclyAccessible: true` con `rds.force_ssl = 1` (ADR-0003, aceptado).
  - Backups automáticos de 7 días y `DeletionProtection: true`.
  - `DeletionPolicy` y `UpdateReplacePolicy` en `Snapshot`.
- **Bucket S3 privado** para la web, más **CloudFront** con Origin Access Control.
  - Errores 403/404 redirigidos a `/index.html` (ADR-0008) y HTTPS obligatorio.
  - `CORS_ALLOWED_ORIGIN` = URL de CloudFront.
- **Límites de la API (SEC-02):**
  - throttling en la HTTP API (`DefaultRouteSettings`);
  - `ReservedConcurrentExecutions` en la Lambda de salud, con valores parametrizados y coherentes
    con `max_connections` de RDS.
  **Valores decididos por el LEAD (delegado por el humano el 2026-11-26):**

  | Parámetro | Valor inicial | Por qué |
  |---|---|---|
  | `ApiThrottlingRateLimit` (HTTP API, peticiones/s sostenidas) | 20 | Un MVP sin usuarios registrados está muy por debajo; corta los aluviones antes de que lleguen a Lambda |
  | `ApiThrottlingBurstLimit` (HTTP API, ráfaga) | 40 | El doble de la tasa, para picos legítimos breves (varias pestañas o recargas) |
  | `HealthReservedConcurrency` (Lambda de salud) | 10 | 1 conexión por instancia → máximo 10 conexiones de la API |
  | `ScraperReservedConcurrency` (Lambda scraper) | 3 | Un mensaje por comercio (Wong, Plaza Vea, Metro) → máximo 3 conexiones |
  | `OrquestadorReservedConcurrency` | 1 | Una ejecución diaria → 1 conexión |

  - **Total de conexiones de la aplicación: 14.** Quedan unas 60 de las ~80 de `db.t4g.micro` para
    migraciones, administración y las APIs futuras de HU-03 y HU-04 (NO VERIFICADO:
    `max_connections` real de la instancia).
  - **La salud no se cachea:** `openapi.yaml` y el criterio 5 del Sprint 0 dicen que ejecuta
    `SELECT 1`. El throttling basta para proteger la base.
  - Todos son **parámetros de la plantilla**, no valores fijos en el código (`CLAUDE.md`).
  - **Riesgo de cuenta nueva:** AWS exige dejar al menos 100 ejecuciones concurrentes sin reservar.
    Las cuentas nuevas a veces arrancan con una cuota total de 10, y entonces **no se puede reservar
    concurrencia**. Por eso cada `*ReservedConcurrency` admite `0` = sin reserva (condición en la
    plantilla). En ese caso la propia cuota de 10 limita las conexiones y el throttling de la API
    sigue activo. La cuota real se comprueba al crear la cuenta (NO VERIFICADO).
- **Lectura de secretos (SEC-01):** permisos `ssm:GetParameter` por función sobre su propio
  parámetro, sin `DB_PASSWORD` en `Environment`.
- **Presupuesto:** una alerta de AWS Budgets (por ejemplo 5 USD/mes) en la cuenta, creada a mano en
  la consola. Fue un pendiente del Sprint 0.

**Costo esperado:** Lambda, SQS, Scheduler, S3 y CloudFront entran en el free tier con este
volumen. La HTTP API es gratis los 12 primeros meses. RDS es gratis 12 meses (750 h/mes) y después
cuesta unos 15 USD/mes. Antes de que eso pase hay que decidir si se paga o se migra a Neon o
Supabase (TECH-DESIGN, riesgos).

### Entornos

| Entorno | Dónde | Base |
|---|---|---|
| Local | Tu máquina (`dev:api`, `dev:web`, `scrape:local`, `test`) | PostgreSQL local, opcional |
| **dev** | AWS `us-east-2`, stack `comparador-dev` | RDS de `dev`: bases `comparador_dev` y `comparador_test` (las pruebas de integración corren contra ella) |
| **prod** | AWS `us-east-1`, stack `comparador-prod` | RDS de `prod`, propia (se crea al desplegar `prod`) |

- Entre entornos **solo cambian la configuración y los secretos, no el código**.
- No hay staging: lo que en local está en verde (veredicto) es lo que se despliega.

### Estrategia de release

**Release directo con changeset revisado.** La elección se justifica así:
- es un MVP sin usuarios con sesión ni datos personales (PRD);
- `dev` absorbe los errores antes de `prod`;
- un corte breve de la web no tiene impacto grave.

Canary y blue/green no compensan su costo aquí.

1. `sam deploy --confirm-changeset`: muestra **qué recursos se crean, cambian o se borran** y
   **espera tu confirmación**. CloudFormation revierte solo si falla.
2. Web: se suben primero los archivos con hash (`assets/*`) y al final `index.html` y
   `version.json`. Después se invalida solo `/index.html` en CloudFront. Así nunca hay un
   `index.html` que apunte a archivos que todavía no existen.

**Primer despliegue en dos pasos:**
1. Desplegar el stack, que crea la API y CloudFront y da sus URLs.
2. Compilar la web con `VITE_API_URL` = URL de la API, poner `CORS_ALLOWED_ORIGIN` = URL de
   CloudFront y desplegar de nuevo.

### Data & Migrations

- Las migraciones (`npm run db:migrate`, node-pg-migrate 9) se ejecutan **desde tu máquina contra
  RDS**, con el usuario de migraciones y **antes** de desplegar el código que las necesita.
  Primero se amplía el esquema; las columnas viejas se quitan en un release posterior.
- Siguen las reglas de `CLAUDE.md`: no bloqueantes (`CONCURRENTLY`), revisadas, y cada ejecución
  contra RDS **con tu confirmación**.
- **Antes de cada migración, snapshot manual de RDS.**
- **Volver a la versión anterior del código no deshace los datos.** Si una migración sale mal, se
  restaura el snapshot o se escribe una migración correctiva; no basta con redesplegar el código
  anterior.
- **Primera puesta en marcha:**
  - crear los usuarios `comparador_api`, `comparador_scraper` y `comparador_migraciones` con el
    usuario maestro;
  - aplicar las 2 migraciones existentes;
  - cargar los comercios en Parameter Store.

### Deploy gates

Como el despliegue es **manual desde tu máquina**, ninguna plataforma impide desplegar si algo
falla. El control es un procedimiento con un script que se niega a seguir.

**Condiciones previas, de una sola vez. Bloquean el primer despliegue:**
1. SEC-01 resuelto: credenciales en `SecureString` y usuarios separados.
2. SEC-02 resuelto: throttling y concurrencia de la API.
3. La plantilla con RDS, S3 y CloudFront revisada con veredicto en verde.

**En cada despliegue**, un script `npm run deploy:prod` (lo genera el DEV) se detiene ante el
primer fallo:
1. Exige estar en `main`, sin cambios sin commit, en un commit con etiqueta `vX.Y.Z` y con
   **Node 22.23.4**.
2. Ejecuta `npm ci`, `npm run lint`, `npm run test`, `npm run test:integration` (contra
   `comparador_test` local), `npm audit --omit=dev` (0 altas y 0 críticas) y
   `sam validate --lint`.
3. Ejecuta `npm run build`.
4. Ejecuta `sam deploy --confirm-changeset` y espera tu "y".
5. Pregunta antes de subir la web.

**Limitación, dicha claramente:** cualquiera con tus credenciales puede ejecutar `sam deploy` a
mano y saltarse el script. Con despliegue manual, el control depende de la disciplina. Si más
adelante quieres un control que no se pueda saltar, hay que pasar a GitHub Actions con un entorno
protegido.

### Verify & Observe

**Justo después de cada despliegue** (smoke tests):
1. `GET <HttpApiUrl>/v1/health` → `200 {"status":"ok","db":"ok"}`, con
   `Access-Control-Allow-Origin` = URL de CloudFront.
2. Abrir la URL de CloudFront: la página `/` muestra **"API: ok"**, `/buscar` carga, y
   `version.json` tiene el SHA desplegado.
3. Comprobar que el stack tiene la etiqueta `commit=<SHA>` correcta.
4. **Solo en el primer despliegue**, y con tu autorización: invocar una vez la Lambda orquestadora
   a mano. Después: log `"Actualización diaria terminada"` con `comerciosOk` = 3, DLQ vacía y filas
   en `publicacion`.

**Observación continua** (ADR-0011, revisión manual):
- logs JSON en CloudWatch (`ejecucionId`, `comercio`);
- revisar cada día la DLQ y el log final de la ejecución de las 06:00;
- la alerta de Budgets.

**Decidido (humano, 2026-11-26): no se añade una alarma de CloudWatch sobre la DLQ.** ADR-0011 se
mantiene: la revisión de la DLQ y de los logs es manual.

### Recovery

| Si falla… | Qué se hace |
|---|---|
| `sam deploy` a mitad | CloudFormation revierte solo al estado anterior. Se revisa el error del changeset |
| El smoke test después de desplegar | Se redespliega la etiqueta anterior (`git checkout vX.Y.(Z-1)` + `npm run deploy:prod`), con tu autorización |
| La web | Se vuelve a subir `web/dist` de la etiqueta anterior y se invalida `/index.html` |
| Una migración | Se restaura el snapshot previo (que crea una instancia nueva, así que hay que actualizar `DbHost`) o se aplica una migración correctiva. Redesplegar el código **no** deshace datos |
| El scraping diario | Ya está aislado: reintentos, DLQ y precios conservados con su fecha (ADR-0011). Si hace falta detenerlo, se desactiva el Schedule |
| Pérdida o borrado de RDS | `DeletionProtection` + backups automáticos de 7 días (restauración a un punto en el tiempo) + snapshot al borrar |

**Incidente:** tú decides cada acción de recuperación. El plan solo las deja escritas.

### Entorno `dev` (CAMBIO-02, 2026-12-08)

Decisiones del humano:

1. **Misma cuenta de AWS, stacks separados:** `comparador-dev` y `comparador-prod`.
2. **Regiones distintas:** `dev` en `us-east-2`, `prod` en `us-east-1`, cada una con un **perfil de
   AWS por entorno limitado a su región** (que `dev` no pueda tocar `prod`).
3. **RDS propio por entorno.** El de `dev` entra en el free tier (750 h/mes, una sola instancia). El
   de `prod` se crea cuando se despliegue `prod`, y **entonces** se decide si se paga (~15 USD/mes) o
   se migra a Neon o Supabase (ADR-0002).
4. **`dev` despliega solo API, scraping y RDS**, sin S3 ni CloudFront. La web se prueba en local con
   `dev:web` apuntando a la API de `dev`.
5. **Las pruebas de integración corren contra `comparador_test` dentro del RDS de `dev`**
   (interpretación del LEAD de "nos vamos a la nube"; el humano puede corregirla). Esa base queda
   expuesta a internet, como el resto del RDS (ADR-0003); usa credenciales de prueba.

Condiciones previas, a cargo del humano (administrador de la cuenta), **antes** de cualquier
despliegue de `dev`:

- **VPC por defecto de `us-east-2`.** RDS la necesita y ADR-0003 no pide una VPC propia. En
  `us-east-1` esta cuenta no tiene VPC por defecto (comprobado el 2026-12-08).
- **Perfil de AWS de `dev`: `AGENT-DEVELOPER-DMC`** (decidido por el humano el 2026-12-09, que
  **reemplaza** a `dmc-deploy-dev`, indicado ese mismo día). Debe poder usar CloudFormation, RDS,
  EC2 y VPC, SSM e IAM de los roles de las Lambdas **limitado a `us-east-2`** (NO VERIFICADO: ver
  gate G-D). **Historia:** en CAMBIO-02 (2026-12-08) este perfil era de solo lectura y solo RDS en
  `us-east-1`; el administrador lo amplió el 2026-12-09 y hoy lee en `us-east-2` y está denegado en
  otras regiones (la escritura sigue sin verificar: se prueba con el changeset). Los scripts no fijan ningún
  perfil: se usa el que esté activo (`AWS_PROFILE`), así que antes de `deploy:dev` hay que activar
  `AGENT-DEVELOPER-DMC`.
- La **alerta de AWS Budgets** del plan.

Cada acción real en AWS sigue pidiéndose por separado, con la confirmación del humano.

## Enmienda 2026-12-09 (aprobada por el humano)

Pone el plan al día con el repo (`main` en `5a13abc`) y fija el objetivo de esta pasada: **el primer
despliegue a `dev`** (`comparador-dev`, `us-east-2`). Perfil de AWS de `dev`: **`AGENT-DEVELOPER-DMC`**
(decidido por el humano el 2026-12-09; sustituye a `dmc-deploy-dev`). Su alcance y su región NO
están verificados para desplegar.

**Estado real que sustituye a lo escrito arriba:**
- Ya existen y tienen veredicto verde (DEPLOY-01, entregas 1 y 2): RDS, S3 y CloudFront en la
  plantilla, `samconfig.toml`, `.nvmrc`/`engines`, `deploy:dev`, `deploy:prod` y `deploy:web`.
  "Falta añadir" y "No existe todavía" ya no aplican a esos puntos.
- La plantilla incluye también HU-03 y HU-04 (`ProductosFunction`: búsqueda, categorías y
  precios) con su concurrencia reservada. Con `ProductosReservedConcurrency` = 10, el total de
  conexiones de la aplicación sube de 14 a 24 (NO VERIFICADO: `max_connections` real).
- **Dev sin concurrencia reservada (2026-12-10, PR #26):** la cuenta AWS nueva tiene cuota total de
  10 ejecuciones concurrentes, así que en `[dev]` de `infra/samconfig.toml` los cuatro
  `*ReservedConcurrency` valen `0` (el riesgo de cuenta nueva descrito arriba). **Prod conserva
  10 / 10 / 3 / 1.** Consecuencias en dev: los valores de la tabla de arriba no se aplican; las cuatro
  funciones comparten la cuota de 10 sin reserva, de modo que el tope de conexiones lo da esa cuota y
  un scraper activo puede quitar concurrencia a la API; el throttling de la API sigue activo. Antes
  de pasar a prod hay que confirmar la cuota de esa cuenta (NO VERIFICADO) y subirla si no alcanza
  para reservar. Veredicto: `informes/VEREDICTO-DEV-SIN-RESERVA.md`.
- Sigue sin existir: cuenta de AWS verificada, CI de ningún tipo, etiquetas `vX.Y.Z` y el script de
  usuarios de base de datos para AWS.

**Gates añadidos, antes del primer `sam deploy` a `dev`** (se comprueban uno a uno y bloquean si
fallan):

| # | Gate | Estado al 2026-12-09 | Responsable |
|---|---|---|---|
| G-A | Entrega 3 de DEPLOY-01 (TLS a RDS con verificación del certificado) fusionada en `main`. Sin ella la conexión real a RDS falla | **Cumplido (2026-12-09):** PR #17 fusionado en `main` (`4577527`) | Humano |
| G-B | `sam` instalado y `sam --version` responde | **Cumplido (2026-12-09):** SAM CLI 1.174.1 en `C:/Program Files/Amazon/AWSSAMCLI/bin` y en el PATH de la máquina | Humano |
| G-C | Node **22.23.4** activo (`.nvmrc`) | **Cumplido (2026-12-09):** `nvm use 22.23.4` activo (hubo que crear `C:
vm4w`, que nvm-windows necesita para el enlace); `node -v` = v22.23.4 también desde herdr | Humano |
| G-D | Perfil `AGENT-DEVELOPER-DMC` válido, con permisos de despliegue y limitado a `us-east-2` (`sts get-caller-identity` y revisión de sus políticas, solo lectura, con autorización) | **Parcial (resondeado el 2026-12-09, solo lectura).** Usuario IAM `AGENT-DEVELOPER`, cuenta `467763720710`. **Lectura confirmada en `us-east-2`:** CloudFormation, EC2/VPC, RDS, SSM, SQS, Lambda y Scheduler. **Límite de región confirmado para lectura:** `us-east-1` y `us-west-2` denegados. **No verificable desde este usuario:** IAM (`iam:ListRoles`, políticas de `DMCDevelopers` y `iam:SimulatePrincipalPolicy` dan `AccessDenied`). **Escritura NO VERIFICADA**; riesgo principal: `iam:CreateRole` e `iam:PassRole` para los roles `comparador-*` de las Lambdas | Humano (administrador), si quiere certeza previa. Si no, la escritura se prueba en el changeset de `deploy:dev`, que falla sin crear nada si faltan permisos |
| G-E | VPC por defecto en `us-east-2` y alerta de Budgets (condiciones de "Entorno dev") | **Cumplida (2026-12-09).** VPC: `vpc-0aa45978dcee9e109`, por defecto en `us-east-2`. Budgets: `comparador-dev-mensual`, **5 USD/mes**, avisos por correo al 85 % real, 100 % real y 100 % pronosticado (el administrador dio `budgets:ViewBudget` al usuario; consultado en solo lectura). Nota: el umbral es 85 %, no 80 % | Humano |
| G-F | `db/setup-aws.sql` versionado: usuarios `comparador_api`, `comparador_scraper` y `comparador_migraciones` con los mismos `GRANT` mínimos que `db/setup-local.sql` (SEC-06) | **Cumplido (2026-12-09):** `CONTRATO-DEPLOY-02` v2.1, veredicto verde (`informes/VEREDICTO-DEPLOY-02.md`, 28/28). Falta fusionar la rama `feature/deploy-02`. Sin verificar contra el RDS real | LEAD (PR) |

**Estado de los gates (2026-12-09, cierre previo al primer `deploy:dev`):** G-A, G-B, G-C, G-E y G-F
**cumplidos**; G-D **parcial** (lectura y límite de región confirmados; escritura sin verificar, se
prueba con el changeset). **Ningún gate bloquea `deploy:dev`.** Falta la autorización explícita del
humano para correrlo, parando en el changeset.

**Gates añadidos para `prod`** (no bloquean `dev`):
- `CorsAllowedOrigin` no puede contener `localhost` en el segundo despliegue (SEC-07).
- Revisión humana de ADR-0003 por la exposición de la base a internet (SEC-01) y, como mínimo, la
  exportación de logs de PostgreSQL a CloudWatch.
- Una etiqueta `vX.Y.Z` en el commit de `main` (hoy no hay ninguna).

**Orden de acciones en `dev`** (cada una con autorización explícita y por separado; el orden de
"Autorizaciones pendientes" se aplica a `dev` sin S3 ni CloudFront, `HabilitarWeb=false`):
1. `npm run deploy:dev` (checks, `sam build` y `sam deploy` con changeset revisado).
2. Crear los usuarios de la base con `db/setup-aws.sql` y guardar sus credenciales en Parameter
   Store (`/comparador/dev/db/api` y `/comparador/dev/db/scraper`).
3. Snapshot de RDS y `npm run db:migrate` con el usuario de migraciones.
4. Cargar `/comparador/dev/comercios`, `UMBRAL_SIMILITUD`, `UMBRAL_BUSQUEDA`,
   `RESULTADOS_POR_PAGINA` y `HORAS_PRECIO_VIGENTE`.
5. Smoke tests: `GET /v1/health`, `GET /v1/productos?q=...` y `GET /v1/productos/{id}/precios`.
6. Invocar a mano la Lambda orquestadora una vez y comprobar `comerciosOk` = 3 y DLQ vacía.

## Autorizaciones pendientes

Ninguna acción está aprobada todavía; solo el plan. Cada acción se pedirá **en su momento y por
separado**.

**Antes de tocar AWS (preparación, sin infraestructura):**
1. ~~Que apruebes este plan~~ — **aprobado el 2026-11-26**.
2. **Tú:** crear la cuenta de AWS, MFA en root, el usuario IAM para desplegar (no root), la alerta
   de Budgets y `aws configure` en tu máquina (`us-east-1`). Las claves nunca pasan por el chat.
3. **Trabajo del DEV**, con contrato y veredicto como en HU-01, en ramas aparte:
   - SEC-01 (secretos y usuarios separados);
   - SEC-02 (throttling y concurrencia; los valores los fija antes el ARCH o tú);
   - recursos de RDS, S3 y CloudFront en la plantilla;
   - `samconfig.toml` sin secretos, `.nvmrc` y `engines`;
   - el script `deploy:prod` con sus controles.

   Esta parte del GENERATE **no la hago yo**: como LEAD no escribo código ni configuración.

**Ya en AWS, cada uno con tu autorización explícita y en este orden:**
4. Primer `sam deploy` (crea el stack, RDS, la cola, la DLQ, el Scheduler, el bucket y CloudFront).
5. Crear los usuarios de base de datos en RDS y guardar sus credenciales en Parameter Store.
6. Snapshot de RDS y aplicar las migraciones existentes en RDS.
7. Cargar `/comparador/prod/comercios` en Parameter Store.
8. Segundo `sam deploy` con la URL de CloudFront en CORS, y subida de la web.
9. Invocar a mano la Lambda orquestadora una vez, para verificar el scraping.

## Registro de ejecución y verificación

**2026-12-09 — Plan cerrado, `dev` sin desplegar.** Contrato `DEPLOY-02` fusionado (PR #20, veredicto
verde 28/28) y gates revisados con consultas de solo lectura (PR #21): G-A, G-B, G-C, G-E y G-F
cumplidos; G-D parcial. **No hay ningún recurso en AWS**: `cloudformation list-stacks` en `us-east-2`
no muestra stacks.

**2026-12-10 — Stack `dev` desplegado.** El primer intento (04:02 UTC) falló y quedó en
`ROLLBACK_COMPLETE`: Lambda rechazó `ReservedConcurrentExecutions` por la cuota de 10 de la cuenta
nueva. Se corrigió en el PR #26 (`*ReservedConcurrency=0` en dev), se borró el stack vacío y se
repitió con `deploy:dev`, que se detuvo en el changeset (22 recursos, todos `Add`). Con autorización
del humano se ejecutó el changeset: `comparador-dev` en `us-east-2` quedó `CREATE_COMPLETE`.
Perfil de AWS: `AGENT-DEVELOPER-DMC` (el `default` tiene claves inválidas). `psql` 17.12 instalado.

**2026-12-10 — Orden de `dev`, paso 2 hecho.** `db/setup-aws.sql` creó `comparador_api`,
`comparador_scraper` y `comparador_migraciones`; `db:check -- --permisos` correcto. Credenciales de
API y scraper en Parameter Store (`SecureString`, `/comparador/dev/db/api` y `/scraper`).
**Decisión del humano:** la contraseña de `comparador_migraciones` **no se guarda**; para
`db:migrate` se reaplica `db/setup-aws.sql` (idempotente) con una contraseña nueva pasada solo por
entorno. Veredicto: `informes/VEREDICTO-DEPLOY-DEV-PASO2.md`. Conexión a RDS: `DB_SSL=true` (y
`DB_SSL_CA_PATH` para verificar el certificado).

**2026-12-10 — Orden de `dev`, paso 3 hecho.** Snapshot manual `comparador-dev-pre-migrate-20261210-0218`
(`available`). `db:migrate` con `comparador_migraciones`, SSL con el certificado verificado (CA de
RDS): 5 migraciones sin bloqueos ni fallos; tablas `categoria`, `comercio`, `producto_grupo` y
`publicacion` más `pgmigrations`. Tras migrar se reaplicó `db/setup-aws.sql`: `pgmigrations` sin
acceso para API y scraper; `db:check -- --permisos` correcto. La contraseña de migraciones no se
guarda; en una próxima migración se reaplica el script antes y después. Veredicto:
`informes/VEREDICTO-DEPLOY-DEV-PASO3.md`.

**2026-12-10 — Orden de `dev`, paso 4 hecho.** Cargados en Parameter Store (`us-east-2`, tipo `String`,
versión 1, sin sobrescribir): `UMBRAL_SIMILITUD=0.6`, `UMBRAL_BUSQUEDA=0.3`,
`RESULTADOS_POR_PAGINA=20`, `HORAS_PRECIO_VIGENTE=24` y `/comparador/dev/comercios` (Wong, Plaza Vea y
Metro; `limitePeticionesPorSegundo` 2; cinco búsquedas; `maxResultadosPorBusqueda` 100). Valores de
`CONTRATO-HU-01`, `CONTRATO-HU-02`, `CONTRATO-HU-03` y `.env.example`; el JSON de comercios lo generó el
DEV y lo aprobó el humano. Los diccionarios `marcas`, `terminosGenericos`, `variantes` y
`palabrasVacias` quedan vacíos (la agrupación de HU-02 puede ser menos precisa hasta definirlos).
Veredicto: `informes/VEREDICTO-DEPLOY-DEV-PASO4.md`.

**2026-12-10 — Orden de `dev`, paso 5 hecho (smoke tests).** Corridos por el LEAD contra la API de dev
(`https://ulszexn7hl.execute-api.us-east-2.amazonaws.com`), solo lectura:
`GET /v1/health` → 200 `{"status":"ok","db":"ok"}`; `GET /v1/productos?q=leche` → 200, lista vacía y
`porPagina` 20; `GET /v1/categorias` → 200 `[]`; `GET /v1/productos/1/precios` → 404 "Producto no
encontrado" (esperado con la base vacía). Confirman: la API llega a la base con `comparador_api` y
SSL, las tablas migradas existen y son legibles, y la Lambda lee los parámetros de Parameter Store.
Primera respuesta en frío de ~2,7 s (conexión a RDS). Veredicto:
`informes/VEREDICTO-DEPLOY-DEV-PASO5.md`.

**2026-12-10 — Orden de `dev`, paso 6 hecho (orquestador). `dev` queda operativo.** Con autorización del
humano, el LEAD invocó a mano `comparador-dev-OrquestadorFunction` (`ejecucionId`
`06c32d18-1b15-41ee-954d-9907af1618c1`): respuesta 200, sin error, `comerciosActivos` = 3. El orquestador
solo encola un mensaje por comercio; el scraper los procesó en ~13 s: Plaza Vea 300 productos
(293 grupos), Metro 288 (268 grupos) y Wong 298 (128 grupos), los tres "Comercio actualizado", **0 logs
de error**, cola y DLQ en 0. Con datos reales: `GET /v1/productos?q=leche` → 200, 221 resultados
(20 por página); `GET /v1/productos/{id}/precios` → 200 con precio, URL y `fechaCaptura`;
`GET /v1/categorias` → 200. Cierra los `NO VERIFICADO` de los pasos 4 y 5 (escritura del scraper,
lectura de `/comercios` y de `UMBRAL_SIMILITUD`, `precios` con un producto real). El Scheduler
(`ScrapingSchedule`, `cron(0 6 * * ? *)`, `America/Lima`) está `ENABLED`: el scraping corre solo cada día
a las 06:00 (Lima). El primer disparo automático fue el 2026-12-10 a las 06:00 Lima (11:00 UTC): 3 de 3
comercios, 898 productos, 0 errores, cola y DLQ en 0 (`informes/VEREDICTO-HU-01.md`). Veredicto: `informes/VEREDICTO-DEPLOY-DEV-PASO6.md`.

**2026-12-10 — DLQ probada en AWS con fallos forzados (caminos A y B).** Con autorización del humano, el LEAD envió a `ScrapingQueue` un mensaje de un comercio falso con una URL `.invalid`: el scraper lo procesó, publicó el motivo en `ScrapingDlq` y no reentregó; el mensaje de prueba se leyó y se borró, y las dos colas quedaron en 0. No se tocó ninguna web real. El camino B (redrive de SQS) también se probó, con un mensaje de cuerpo inválido y sin cambiar la cola: 3 entregas fallidas cada 30 min y traslado a la DLQ a los 90 minutos; el mensaje se leyó y se borró y las colas quedaron en 0. Detalle en `informes/VEREDICTO-HU-01.md`.

**2026-12-10 — Hallazgo: la cuota de Lambda ya produce errores.** `aws lambda get-account-settings` confirma `ConcurrentExecutions` = 10 y `UnreservedConcurrentExecutions` = 10 (antes solo se había deducido del error de despliegue). Con 20 peticiones concurrentes a la API de dev, 4 de 92 devolvieron 503 y CloudWatch registró 37 *throttles* de `ProductosFunction`. Las cuatro funciones comparten esas 10 ejecuciones: el scraper (06:00 Lima) y la API compiten, y `prod`, en la misma cuenta, tendría el mismo límite y no podría desplegarse con la reserva 10 / 10 / 3 / 1. Se resuelve pidiendo un aumento en Service Quotas (Lambda, *Concurrent executions*). Mediciones de conexiones y de latencia en `informes/DEV-VERIFICACION-CONEXIONES.md` y en los apéndices de `informes/VEREDICTO-HU-03.md` y `HU-04.md`.

**2026-12-10 — La cuota de Lambda subió de 10 a 1000.** El humano solicitó el aumento y AWS lo aprobó:
`aws lambda get-account-settings` (perfil `AGENT-DEVELOPER-DMC`, `us-east-2`) devuelve
`ConcurrentExecutions` = 1000 y `UnreservedConcurrentExecutions` = 1000. El usuario `AGENT-DEVELOPER` no tiene
permiso sobre Service Quotas, así que el historial de la solicitud no se pudo consultar; el valor se leyó
directamente de la cuenta. **Efecto:** desaparece el bloqueante de `prod` (la reserva 10 / 10 / 3 / 1 cabe y
sobran más de 100 sin reservar, que es lo que AWS exige) y el riesgo de 503 por estrangulamiento entre la API
y el scraper. **Pendiente en `dev`:** el stack sigue con `*ReservedConcurrency` = 0 (parche del PR #26); hay
que devolverlo a 10 / 10 / 3 / 1 con un `deploy:dev` autorizado y changeset revisado, y entonces verificar
la concurrencia reservada y medir las conexiones con más de 10 concurrentes.

**2026-12-10 — Calidad de la agrupación medida y mejorada en dev.** El LEAD midió 683 grupos de dev: precisión del 100 % (0 mezclas erróneas) pero recall bajo con Plaza Vea (~33–47 %), porque `/comparador/dev/comercios` no tenía diccionarios. Con autorización del humano, el DEV subió la versión 2 del parámetro con `variantes.presentacion` (bolsa, botella, lata, caja, pote, doypack, sachet, frasco, tarro), hizo un snapshot (`comparador-dev-pre-reagrupar-20261210-1107`) y ejecutó `db:reagrupar`: 22 publicaciones reagrupadas, 0 mezclas erróneas, y el recall de Plaza Vea subió a ~72–98 %. Los próximos scrapings agrupan ya con el diccionario. Rollback: subir el JSON versión 1 y volver a reagrupar. Veredicto: `informes/VEREDICTO-CALIDAD-AGRUPACION.md`.

**2026-12-10 — `NO VERIFICADO` de las HU: ninguno sin decisión.** Los cuatro que quedan sin verificar los aceptó el humano: las 24 conexiones a la base (aritmética: 1 conexión por instancia medida, techo 24 de 76), la concurrencia reservada (se verifica en el primer despliegue con reservas), el límite de 2 peticiones por segundo y `robots.txt` contra las webs reales (evidencia indirecta: 12/12 en local y dos corridas reales en AWS con 0 logs de error) y la reagrupación a la vez que el scraper (ya aceptado). Motivo, riesgo residual y qué los cerraría de verdad en `informes/VEREDICTO-ACEPTACION-NO-VERIFICADOS.md`.

**2026-12-10 — `dev` vuelve a las reservas de concurrencia 10 / 10 / 3 / 1 (PR #38) y se cierra HU-03.** Con autorización del humano, el LEAD ejecutó `deploy:dev` desde `main` (`c6e7b4a`). El script se negó a desplegar mientras hubiera cambios sin commit (un gate útil); el LEAD guardó su dashboard en una rama y repitió con el árbol limpio. **Changeset:** 22 `Modify`, uno por recurso, y no los 4 esperados. Se comprobó que el template desplegado y el del changeset eran **idénticos** (0 líneas distintas): cambiaban solo los 4 parámetros de reserva (0 → 10 / 10 / 3 / 1) y el tag `commit` del stack (`179531…` → `c6e7b4a`), que CloudFormation aplica como `Modify` a todos los recursos; ninguno con reemplazo, salvo el enlace cola-scraper, marcado `Conditional` (no se reemplazó). **Resultado:** `UPDATE_COMPLETE`, sin eventos fallidos; reservas verificadas con `get-function-concurrency` (10 / 10 / 3 / 1) y 976 de 1000 sin reservar; programador, enlace cola-scraper, colas, RDS y API sanos. **Carga:** con 20 usuarios sin pausa, `ProductosFunction` llegó a su tope de 10 y devolvió 194 *throttles*; con 8 usuarios y pausa, 579 de 579 respuestas 200 (p95 163 ms). **Lección:** el criterio de «sin 503 con 20 concurrentes» estaba mal planteado, porque una reserva de 10 devuelve 503 por encima de 10 simultáneas; es el diseño. Si se quiere más margen, la reserva de Productos puede subir hasta ~30 sin riesgo para la base (30 conexiones simultáneas probadas), decisión del humano. Las 24 conexiones: la base aguanta 30 simultáneas (`informes/DEV-VERIFICACION-24-CONEXIONES.md`). **HU-03 queda sin `NO VERIFICADO`.** Detalle en `informes/VEREDICTO-HU-03.md`.

**2026-12-10 — Decisión: subir la reserva de `ProductosFunction` a 30 en `dev`; `prod` después.** A la vista del hallazgo de los 503, el humano decidió subir la reserva de Productos de 10 a 30 **solo en `dev`**. El techo de conexiones queda en 44 de 76 utilizables (30 + 10 + 3 + 1), con la base probada hasta 30 conexiones simultáneas. El LEAD encargó el cambio al DEV (rama `chore/dev-productos-reserva-30`, solo la sección `[dev]` de `infra/samconfig.toml`, sin desplegar). **`prod` no se modifica ahora:** es infraestructura de producción, exige validación explícita y se verá más adelante junto con sus gates; hoy conserva 10 / 10 / 3 / 1 y usa también `db.t4g.micro`, de modo que el mismo valor de 30 sería igual de seguro allí.

**2026-12-10 — Verificación de HU-01 #2 y HU-02 #2 (TESTER).** El TESTER entregó (`692a0b6`) las dos tareas. **HU-01 #2:** una sola corrida real contra Wong, con la autorización del humano, desde una IP local: 11 peticiones, 0 respuestas 429, 403 o 5xx, máximo 2 por ventana de 1 s, `robots.txt` primero y 0 rutas prohibidas (`tests/manual/medirLimiteWong.js`, fuera de Jest y de CI). **HU-02 #2:** la prueba de `reagrupar` y el scraper a la vez (`tests/integration/hu02/reagruparConcurrente.test.js`) **falla en 1 de 7 casos**, reproducido por el LEAD: `reagrupar()` lee las publicaciones sin bloqueo y, si el scraper confirma antes de que aplique, quedan grupos duplicados. Sin cuelgues ni deadlock. **Decisión del humano pendiente:** mantener la mitigación operativa (no ejecutar `db:reagrupar` mientras el scraper trabaja) y documentarla, o corregirlo con un cambio de contrato y de código. Mientras tanto la prueba del caso 6 queda roja a propósito. Observación abierta: Wong da 485 productos desde una IP local y 298 o 299 desde la Lambda. Veredicto: `informes/VEREDICTO-VERIFICACION-HU01-HU02.md`.

**Siguiente paso (no ejecutado, a la espera del humano):** decidir qué hacer con el hallazgo de HU-02 #2 (`reagrupar` lee sin bloqueo), completar el cambio de reserva de Productos en `dev` (entrega del DEV, revisión, `deploy:dev` hasta el changeset y su ejecución, cada paso con autorización, y repetir la carga de 20 usuarios), decidir la reserva de `prod` junto con sus gates (CORS sin `localhost` (SEC-07), revisión de ADR-0003 (SEC-01) y etiqueta `vX.Y.Z`) y cerrar `dev` (decidir qué hacer con el RDS y el Scheduler si no se va a usar). La cuota de la cuenta ya no es un gate.
