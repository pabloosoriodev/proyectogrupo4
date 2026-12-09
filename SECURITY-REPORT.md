# Security Pass — Comparador de precios entre comercios/supermercados

Fecha: 2026-12-09
Rama revisada: `chore/e2e-buscar-comparar-precios` (HEAD `e9d4f5e`, con HU-01 a HU-04, DEPLOY-01 y el E2E)

Este pase **reemplaza** al del 2026-11-24 (queda en el historial de git). El estado de sus cinco
hallazgos está en la sección "Estado de los hallazgos anteriores".

**Alcance revisado:**
- Producto: `PRD.md`, `hus/`.
- Arquitectura: `TECH-DESIGN.md`, `adrs/0001`–`0012`, `DEPLOY-PLAN.md`.
- Especificaciones: `contratos/`, `openapi.yaml`.
- Código: `api/`, `scraper/`, `shared/`, `db/`, `web/`, `infra/template.yaml`, `infra/samconfig.toml`
  e `infra/scripts/`.
- Configuración: `.env.example`, `.gitignore`, `.npmrc`. `.env` existe en disco, pero está ignorado
  y no figura en el historial de git (solo se comprobó que no se sube; no se leyeron sus valores).
- Dependencias: `package.json` y `package-lock.json`.
- Pruebas: `tests/` (se buscaron pruebas de seguridad; no se ejecutó la suite).

**Capas omitidas:** CI/CD (no hay `.github/` ni pipeline; el despliegue es manual desde la máquina
del humano, `DEPLOY-PLAN.md`). Tampoco se revisó infraestructura desplegada: sigue sin haber cuenta
de AWS ni stack. Todo lo de AWS se juzga **sobre la plantilla**, no sobre un entorno real.

**Auditoría de dependencias:** `npm audit` en modo lectura (sin `fix`).
- `npm audit --omit=dev` → **0 vulnerabilidades** en producción.
- `npm audit` completo → **3** (1 crítica, 1 alta, 1 baja), todas en herramientas de desarrollo.
  Ver SEC-05.

## Resumen ejecutivo

El sistema compara precios públicos de supermercados. **No tiene cuentas, pagos ni datos
personales** (PRD), así que el riesgo es bajo y se concentra en la integridad y la disponibilidad
de los precios.

Desde el pase anterior el equipo corrigió lo importante: las contraseñas salieron de las variables
de entorno (ahora `SecureString` y un usuario por componente), la API tiene límites de peticiones y
concurrencia, y el enlace que viene de las webs de terceros solo se abre si empieza por `http(s)`,
con prueba. **No hay hallazgos críticos ni altos.**

Lo que queda abierto es una decisión de arquitectura ya tomada (la base de datos accesible desde
internet, SEC-01) y mejoras menores de resistencia a abuso y de reproducibilidad. Ninguna impide un
primer despliegue a `dev`; SEC-01 conviene revisarla antes de `prod`.

## Fortalezas de seguridad

- **SQL parametrizado en todo el código.** La búsqueda y los precios reciben el término, la marca,
  la categoría y el id como parámetros (`api/src/handlers/productos.js:85-93`, `precios.js:62`). El
  término se normaliza a `[a-z0-9 ]`, así que no lleva comodines de `LIKE`. El id se valida con
  `^\d+$` y 18 dígitos como máximo (`precios.js:10,52-55`).
- **Validación de entrada en la API:** término de 2 a 100 caracteres, `page` entero positivo y
  configuración inválida que hace fallar la función en vez de seguir con valores raros.
- **Una API que solo lee.** El usuario `comparador_api` solo tiene `SELECT` y el del scraper no
  tiene `DELETE` (`db/setup-local.sql:74-87`); las migraciones usan otro usuario. Cada Lambda lee
  únicamente su propio parámetro (`infra/template.yaml`, `SSMParameterReadPolicy` por función).
- **Secretos fuera del código y de las variables de entorno.** En AWS las credenciales se leen de
  Parameter Store al arrancar (`shared/src/credenciales.js`), el error no incluye el contenido
  (`:30`) y la contraseña maestra de RDS la gestiona Secrets Manager (`ManageMasterUserPassword`).
  `.env` está ignorado (`.gitignore:5-7`).
- **Límites de abuso en la API:** 20 peticiones por segundo y ráfaga de 40 en la HTTP API,
  concurrencia reservada por función, una conexión por instancia y `query_timeout` de 3 s
  (`template.yaml`, `shared/src/db.js:18`).
- **Datos de terceros tratados como no confiables en la web:** React escapa el texto, no hay
  `dangerouslySetInnerHTML`, y el enlace solo se muestra con `http(s)` y `rel="noopener noreferrer"`
  (`web/src/pages/ProductPage.jsx:30-32,59`). Lo prueba `tests/web/producto.test.js:246`.
- **Scraping responsable:** `robots.txt` según RFC 9309 con cierre seguro ante errores 5xx,
  límite de peticiones, `User-Agent` propio y timeout en cada petición.
- **Resiliencia:** DLQ y reintentos en el pipeline (`ScrapingDlq`, `RedrivePolicy`), escritura
  todo o nada por comercio.
- **Frontera con AWS bien acotada:** bucket S3 sin acceso público, solo CloudFront lee (OAC),
  HTTPS obligatorio, RDS cifrado, con SSL forzado (`rds.force_ssl`) y con `DeletionPolicy: Snapshot`.
- **Guardas de despliegue:** `deploy:prod` exige rama `main`, árbol limpio, etiqueta `vX.Y.Z`,
  `npm audit --omit=dev --audit-level=high`, y `sam deploy` con confirmación manual. Los comandos
  externos solo aceptan argumentos con caracteres seguros (`comun.js:27-33`).
- **Logs sin datos sensibles:** el logger no serializa pilas ni configuración
  (`shared/src/logger.js`), y ningún handler registra el término buscado.

## Estado de los hallazgos anteriores

| Antes | Estado | Evidencia |
|---|---|---|
| SEC-01 contraseña en texto plano y un solo usuario | **Resuelto en la plantilla** | `template.yaml`: `DB_CREDENTIALS_PARAMETER` en lugar de `DB_PASSWORD`; tres usuarios; `ssm:GetParameter` por función |
| SEC-02 API sin límites | **Resuelto en lo esencial** (queda SEC-02 abajo como residual) | `ThrottlingRateLimit/BurstLimit` y `ReservedConcurrentExecutions` |
| SEC-03 enlace y precio sin validar | **Mitigado en la web**; sin cambios al guardar | `ProductPage.jsx:30-32`. Sigue como SEC-04 |
| SEC-04 redirecciones y tamaño de respuesta | **Sin cambios** | `scraper/src/http/clienteHttp.js`. Sigue como SEC-03 |
| SEC-05 dependencias de desarrollo (19) | **Mejorado: 3** | Ver SEC-05 |

## Findings

### MEDIUM

**ID:** SEC-01
**Title:** La base de datos es alcanzable desde todo internet, incluido el usuario maestro
**Severity:** MEDIUM
**Confidence:** HIGH
**Category:** Superficie de ataque / exposición de red
**Affected artifact:** Infraestructura (`infra/template.yaml`); arquitectura (ADR-0003)
**Location:** `infra/template.yaml:133-141` (`DbSecurityGroup`, `CidrIp: 0.0.0.0/0`) y
`:165` (`PubliclyAccessible: true`).
**Description:** el puerto 5432 está abierto a cualquier IP, y el usuario maestro
(`comparador_admin`) tiene los mismos accesos de red que el de solo lectura. ADR-0003 lo decidió
así a propósito, porque las Lambdas están fuera de una VPC y no tienen IP fija. Lo que se mitigó
es la **autenticación** (SSL obligatorio, contraseñas en Parameter Store y Secrets Manager); lo
que no se mitigó es la **exposición**.
**Evidence:** el grupo de seguridad y `PubliclyAccessible` en las líneas citadas. No hay filtro
por origen, ni registro de intentos fallidos configurado (`EnableCloudwatchLogsExports` no aparece
en `Database`), ni alarma alguna.
**Attack scenario:**
- Quien tenga el nombre de host del RDS (aparece en la salida `DbEndpoint` y en DNS) puede probar
  contraseñas contra `comparador_admin`, que es un usuario conocido por el repositorio.
- Una vulnerabilidad del motor PostgreSQL antes de autenticar se puede explotar sin más
  intermediarios.
- Un volumen alto de conexiones, aunque falle la autenticación, consume conexiones del `t4g.micro`
  y degrada la API, que también las necesita.
**Potential impact:** pérdida de integridad o disponibilidad de todos los precios. Probabilidad
baja si las contraseñas son largas y aleatorias, pero el impacto es el total del sistema.
**Existing mitigation:** SSL forzado, contraseñas fuertes en gestores de secretos, usuarios con
mínimo privilegio, cifrado en reposo, snapshot y backups de 7 días. No hay datos personales.
**Recommended remediation:** esto es una decisión humana, no un arreglo directo. Opciones, de
menor a mayor cambio: (a) mantener la decisión y añadir exportación de logs de PostgreSQL a
CloudWatch con una alarma de fallos de autenticación; (b) el usuario maestro no se usa en la
operación diaria y se confirma que su contraseña es larga y aleatoria; (c) meter las Lambdas en
una VPC con acceso a los servicios de AWS que usan y cerrar el puerto al exterior (requiere
decidir el coste de la salida a internet del scraper).
**Suggested verification:** tras el primer despliegue a `dev`, intentar una conexión con una
contraseña errónea y comprobar que queda registrada y que la alarma salta.
**Required change type:** DESIGN / ADR CHANGE (revisar ADR-0003).

### LOW

**ID:** SEC-02
**Title:** El límite de peticiones es global: un solo cliente puede consumir todo el cupo
**Severity:** LOW
**Confidence:** HIGH
**Category:** Disponibilidad / abuso de recursos
**Affected artifact:** Infraestructura (`infra/template.yaml`)
**Location:** `HttpApi` → `DefaultRouteSettings` (`ThrottlingRateLimit: 20`, `ThrottlingBurstLimit: 40`);
`CloudFront` sin WAF ni política de respuestas.
**Description:** el *throttling* de la HTTP API cuenta peticiones de **todos** los clientes
juntos. Protege a la base de datos (era el objetivo del pase anterior) pero no impide que una sola
IP con un bucle de 20 peticiones por segundo deje a los usuarios legítimos con respuestas 429.
La API es pública y sin login, así que no hay otra forma de distinguir clientes.
**Evidence:** no hay `AWS::WAFv2::*` en la plantilla ni límite por IP. `GET /v1/productos` hace una
búsqueda por similitud sobre toda la tabla de grupos
(`productos.js:17-62`), así que cada petición es relativamente cara.
**Attack scenario:** un script mantiene la API saturada; la web muestra "No pudimos cargar...".
**Potential impact:** indisponibilidad temporal de la búsqueda. No hay pérdida de datos.
**Existing mitigation:** concurrencia reservada y *timeouts* de conexión evitan que la base caiga.
Para un comparador sin datos sensibles, el daño es de reputación.
**Recommended remediation:** aceptarlo mientras el tráfico sea bajo. Si se vuelve un problema, un
AWS WAF con regla de tasa por IP delante de CloudFront o de la API (tiene coste mensual) o una
caché de CloudFront para las respuestas de búsqueda.
**Suggested verification:** ante un abuso real, medir los 429 en las métricas de la API.
**Required change type:** ACCEPT RISK.

**ID:** SEC-03
**Title:** El cliente HTTP del scraper sigue redirecciones a cualquier destino y lee respuestas sin límite de tamaño
**Severity:** LOW
**Confidence:** MEDIUM
**Category:** Consumo de recursos / SSRF acotado
**Affected artifact:** Código (`scraper/`); especificación (contrato HU-01)
**Location:** `scraper/src/http/clienteHttp.js:9-14,22` (`fetch` sin `redirect: 'manual'` y
`respuesta.text()` sin límite).
**Description:** igual que SEC-04 del pase anterior. `fetch` sigue redirecciones por defecto y el
cuerpo se lee entero en memoria. Los destinos de la configuración son confiables (vienen de
Parameter Store), pero la respuesta de ese comercio no lo es.
**Evidence:** el `fetch` no fija `redirect` y no hay comprobación de `Content-Length` ni de
tamaño leído. La Lambda del scraper tiene 256 MB.
**Attack scenario:** un comercio comprometido o con un error responde con un cuerpo de cientos de
MB, o redirige a otro host. La Lambda agota memoria o tiempo, el mensaje va a la DLQ y ese comercio
no se actualiza ese día.
**Potential impact:** un comercio sin actualizar. No llega a afectar a la base ni a otros
comercios (concurrencia 3, un mensaje por comercio).
**Existing mitigation:** `AbortSignal.timeout`, reintentos acotados y DLQ.
**Recommended remediation:** `redirect: 'manual'` (o permitir solo el mismo host) y cortar la lectura
a un máximo (por ejemplo 5 MB). Cambia el comportamiento observable, así que requiere versión nueva
del contrato.
**Suggested verification:** prueba con un servidor falso que redirija a otro host y otro que
envíe un cuerpo mayor que el máximo.
**Required change type:** ACCEPT RISK (ya aceptado por el humano el 2026-11-24; se reconfirma o se
pasa a SPEC CHANGE).

**ID:** SEC-04
**Title:** El enlace y el precio de las webs de terceros se guardan sin validar; la protección está solo en la web
**Severity:** LOW
**Confidence:** HIGH
**Category:** Validación de datos de terceros
**Affected artifact:** Código (`scraper/src/adaptadores/vtex.js`, `api/src/handlers/precios.js`)
**Location:** `vtex.js:25-27,48` (solo `textoONulo(link)` y precio ≥ 0); `precios.js:79` (devuelve
`url` tal cual).
**Description:** el adaptador acepta cualquier texto como `link` y cualquier precio finito mayor o
igual que 0. La API lo reenvía sin filtrar. La web actual sí lo neutraliza
(`esEnlaceSeguro`), pero cualquier otro consumidor del `openapi.yaml` recibirá un posible
`javascript:` o `data:`. La base permite `precio_regular` 0.
**Evidence:** no hay validación de esquema en el adaptador. La prueba
`tests/web/producto.test.js:246` demuestra que la web filtra, no que la API lo haga.
**Attack scenario:** un comercio comprometido publica `link: "javascript:..."`. Hoy no ejecuta
nada, porque la web no crea el enlace. Un cliente futuro (app móvil, otra web) podría ejecutarlo.
Un precio de 0 aparece como "más barato" y destaca en la comparación.
**Potential impact:** bajo hoy; engaño al usuario con un precio absurdo o ejecución de script en un
cliente futuro.
**Existing mitigation:** la defensa en la web, con prueba. React escapa el texto.
**Recommended remediation:** validar en el adaptador que `link` sea `http(s)` y del dominio del
comercio, y descartar con aviso (`omitido`) los precios en 0 o fuera de un rango razonable. Es un
cambio de comportamiento observable.
**Suggested verification:** pruebas del adaptador con `javascript:`, `data:` y precio 0.
**Required change type:** ACCEPT RISK (aceptado el 2026-11-24; la mitigación en la web lo reduce);
si se quiere cerrar, SPEC CHANGE.

**ID:** SEC-05
**Title:** Tres vulnerabilidades en dependencias de desarrollo (1 crítica, 1 alta, 1 baja), ninguna en producción
**Severity:** LOW (la herramienta marca la `cross-spawn` como crítica; se rebaja con justificación)
**Confidence:** HIGH
**Category:** Dependencias / cadena de suministro
**Affected artifact:** `package-lock.json`
**Location:** `node_modules/cross-spawn` (7.0.6, vía `eslint` y `jest-changed-files → execa`),
`node_modules/ws` (8.22.0, vía `jest-environment-jsdom → jsdom`), `minimatch` (11.0.x en
`glob` y `test-exclude`).
**Description:** `npm audit` informa:
- `cross-spawn` (crítica): inyección de comandos en Windows con archivos por lotes y argumentos mal
  citados (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f);
- `ws` (alta): agotamiento de memoria por *pongs* automáticos (GHSA-37g9-w4hg-h9qr);
- `minimatch` (baja): GHSA-3924-r96c-gp9w.
**Evidence:** salida de `npm audit` y `npm ls cross-spawn ws`. `npm audit --omit=dev` da 0.
**Attack scenario:** `cross-spawn` solo es explotable si un atacante controla los argumentos de un
comando que ejecuta ESLint o Jest en Windows; `ws` solo si Jest en `jsdom` conecta a un servidor
WebSocket hostil. Ninguno ocurre con el código propio ni llega al paquete de las Lambdas.
**Potential impact:** solo en la máquina de desarrollo. Severidad real baja por no estar en
producción y no manejar entradas externas.
**Existing mitigation:** el gate de `deploy:prod` audita solo producción (`--omit=dev`) y se detiene
con una alta; los scripts propios usan una lista blanca de argumentos (`comun.js:27-33`).
**Recommended remediation:** actualizar en una rama de mantenimiento (el propio `npm audit` indica
que hay arreglo disponible), revisando el diff del `package-lock.json`. Este pase no lo ejecutó.
**Suggested verification:** `npm audit` debe bajar a 0 y `npm audit --omit=dev` seguir en 0.
**Required change type:** CODE FIX (mantenimiento de dependencias, ruta DEV).

**ID:** SEC-06
**Title:** Los usuarios de PostgreSQL y sus permisos en AWS son un paso manual sin script versionado
**Severity:** LOW
**Confidence:** MEDIUM
**Category:** Reproducibilidad de controles de seguridad
**Affected artifact:** `db/setup-local.sql`, `DEPLOY-PLAN.md`
**Location:** `db/setup-local.sql:74-87`; `DEPLOY-PLAN.md:165-168`.
**Description:** el script que define los `GRANT` mínimos y los `ALTER DEFAULT PRIVILEGES` es solo
local (usa `comparador_app` como dueño). En AWS el plan dice "crear los usuarios `comparador_api`,
`comparador_scraper` y `comparador_migraciones` con el usuario maestro", sin script. Si no se
replican las mismas reglas, una tabla nueva podría quedar sin `SELECT` para la API o, peor, con
permisos de sobra, y el mínimo privilegio (la mejor fortaleza del pase) dependería de la memoria.
**Evidence:** ninguna plantilla ni script del repositorio crea usuarios en RDS. Las
`ALTER DEFAULT PRIVILEGES` nombran `FOR ROLE comparador_app`, no `comparador_migraciones`.
**Confidence note:** media; puede existir un procedimiento fuera del repositorio.
**Attack scenario:** el humano crea el usuario de la API con `GRANT ALL` por prisa; la API vuelve a
tener escritura, que es justo lo que SEC-01 del pase anterior quería evitar.
**Potential impact:** pérdida del mínimo privilegio de forma silenciosa.
**Existing mitigation:** el plan lo describe y exige veredicto antes del primer despliegue.
**Recommended remediation:** un `db/setup-aws.sql` versionado, con contraseñas como variables de
`psql` (nunca en el archivo) y `FOR ROLE comparador_migraciones`, más una consulta de verificación
(`has_table_privilege`) que `db:check` ejecute.
**Suggested verification:** contra una base de prueba, comprobar que el usuario de la API no puede
`INSERT` ni `UPDATE`, y que una tabla nueva creada por el usuario de migraciones queda legible.
**Required change type:** CODE FIX.

### INFO

**ID:** SEC-07
**Title:** El origen CORS de `prod` apunta a `http://localhost:5173` hasta el segundo despliegue
**Severity:** INFO
**Confidence:** HIGH
**Category:** Configuración por defecto insegura (transitoria)
**Affected artifact:** `infra/samconfig.toml`
**Location:** `samconfig.toml`, `[prod.deploy.parameters]`, `CorsAllowedOrigin`.
**Description:** el primer despliegue a `prod` publica la API con un origen de desarrollo porque
la URL de CloudFront aún no existe. El plan ya lo prevé como "primer despliegue en dos pasos". No es
una vulnerabilidad, porque CORS no protege una API pública sin sesión, pero deja la web rota hasta
el segundo paso.
**Evidence:** el valor en `samconfig.toml`.
**Attack scenario:** ninguno de seguridad.
**Potential impact:** funcional, no de seguridad.
**Existing mitigation:** el plan de despliegue lo documenta.
**Recommended remediation:** añadir al *deploy gate* de `prod` una comprobación de que
`CorsAllowedOrigin` no contiene `localhost` en la segunda ejecución.
**Suggested verification:** `deploy:prod` se bloquea si el origen contiene `localhost`.
**Required change type:** PROCESS / HARNESS CHANGE.

**ID:** SEC-08
**Title:** La web no envía cabeceras de seguridad (CSP, HSTS, `X-Content-Type-Options`)
**Severity:** INFO
**Confidence:** HIGH
**Category:** Endurecimiento
**Affected artifact:** `infra/template.yaml` (`WebDistribution`)
**Location:** `WebDistribution.DefaultCacheBehavior` sin `ResponseHeadersPolicyId`.
**Description:** CloudFront sirve la SPA sin una política de cabeceras. React escapa el contenido y
no hay HTML dinámico, por lo que el riesgo actual es muy bajo; una CSP sería defensa en
profundidad por si un cambio futuro introduce `innerHTML`.
**Evidence:** ausencia de la política en la plantilla (el grep de `Content-Security` en `infra/`
no devuelve nada).
**Attack scenario:** hipotético, depende de un fallo futuro.
**Potential impact:** bajo.
**Existing mitigation:** React, ausencia de `dangerouslySetInnerHTML`, enlace con `rel`.
**Recommended remediation:** usar la política administrada de AWS `SecurityHeadersPolicy` (sin
coste) y una CSP propia que permita solo el origen de la API.
**Suggested verification:** `curl -I` de la URL de CloudFront en `prod`.
**Required change type:** CODE FIX.

## Prioridad

1. **SEC-01**, antes de `prod` (no bloquea `dev`): es una decisión de arquitectura, así que conviene
   resolverla con tiempo. Se puede empezar por los registros y la alarma, que no requieren cambiar
   el ADR.
2. **SEC-06**, antes del primer despliegue: define si el mínimo privilegio sobrevive en AWS.
3. **SEC-05**, mantenimiento normal; es la más rápida de cerrar.
4. **SEC-07 y SEC-08**, junto con el segundo despliegue de `prod` (CORS y cabeceras).
5. **SEC-02, SEC-03 y SEC-04**: riesgos aceptados o por aceptar; se revisan si el tráfico crece o si
   aparece un segundo cliente de la API.

Ningún hallazgo bloquea el veredicto del E2E ni el trabajo actual.

## Gobernanza / Decisión requerida

- **SEC-01 (DESIGN / ADR CHANGE):** requiere que el humano revise ADR-0003. Mantener la base
  pública fue una decisión consciente por coste y simplicidad; este pase solo señala que lo que
  queda sin mitigar es la exposición, y propone opciones. No se resuelve sin esa decisión.
- **SEC-02 (ACCEPT RISK):** aceptar que un cliente pueda saturar el cupo global mientras el tráfico
  sea bajo.
- **SEC-03 y SEC-04 (ACCEPT RISK):** ya aceptados el 2026-11-24. Hay que **reconfirmar** la
  aceptación, porque ahora la API ya expone el enlace (HU-04) y solo la web actual lo neutraliza. Si
  se prefiere cerrarlos, hace falta una nueva versión del contrato.

Los demás (SEC-05, SEC-06, SEC-07 y SEC-08) son CODE FIX o PROCESS / HARNESS CHANGE y no requieren
decisión de producto ni de arquitectura.

## Decisiones del humano (2026-12-09)

| Finding | Decisión | Consecuencia |
|---|---|---|
| SEC-02 | Riesgo aceptado | Se revisa si el tráfico crece (WAF con regla de tasa por IP o caché de CloudFront) |
| SEC-03 | Riesgo aceptado | Reconfirma la aceptación del 2026-11-24; no se abre nueva versión del contrato |
| SEC-04 | Riesgo aceptado | Reconfirma la aceptación del 2026-11-24; se revisa si aparece un segundo cliente de la API |
| SEC-01 | Sin decisión | Sigue pendiente: revisar ADR-0003 antes de `prod` |
| SEC-05, SEC-06, SEC-07, SEC-08 | Sin decisión | Siguen como CODE FIX o PROCESS / HARNESS CHANGE |
