# CAMBIO-02 — Entorno de desarrollo también en AWS

**Pedido:** "si queremos cambiar esa definición donde para el entorno de desarrollo también se use AWS"
**Fecha del análisis:** 2026-12-08 · **Rama analizada:** `feature/hu-02-agrupacion` · **Autor:** LEAD
**Estado:** **Aprobado por el humano el 2026-12-08** (decisiones 1 a 5; ver "Decisiones"). Se actualizó
`DEPLOY-PLAN.md` y se escribió `CONTRATO-DEPLOY-01` v3 (pendiente de aprobación). No se creó nada en AWS.

## 1. Resumen del cambio

`DEPLOY-PLAN.md` (aprobado el 2026-11-26) define un único entorno en AWS, `prod`, y deja
desarrollo y pruebas en la máquina del humano con PostgreSQL local. Se propone agregar un entorno
**`dev` en AWS**, con su propio stack SAM (`comparador-dev`), para poder validar contra un RDS
real (`pg_trgm`, SSL, red pública).

## 2. Hallazgos de esta sesión (lectura de AWS con el perfil `AGENT-DEVELOPER-DMC`)

- La cuenta `467763720710` no tiene **ninguna instancia RDS, VPC, subred, security group ni stack**
  en `us-east-1` (consultas de solo lectura).
- En `us-east-1` **no existe la VPC por defecto**, y RDS necesita una para crear la instancia.
- El perfil solo puede **consultar** RDS en `us-east-1`; en `us-east-2`, `us-west-1`, `us-west-2` y
  `eu-west-1` todo está denegado. No puede crear VPC, security groups ni instancias (`--dry-run`
  denegado). Tampoco puede leer Parameter Store.
- La máquina local no tiene PostgreSQL ni Docker en marcha, por lo que las pruebas de integración
  de HU-02 no han podido ejecutarse (ver `informes/VEREDICTO-HU-02.md`).

## 3. Impacto por pieza

| Pieza | ¿Cambia? | Qué cambia |
|---|---|---|
| `DEPLOY-PLAN.md` — "Decisiones del humano" | **sí** | Reemplazar "solo entorno `prod`" por `dev` y `prod` |
| `DEPLOY-PLAN.md` — "Entornos" | **sí** | Agregar `dev` (AWS) con su región, stack y base |
| `DEPLOY-PLAN.md` — "Estrategia de release" y "Deploy gates" | **sí** | Hoy: "solo un commit de `main` con etiqueta `vX.Y.Z`". Para `dev` se propone permitir ramas, sin etiqueta; `prod` queda igual |
| `DEPLOY-PLAN.md` — "Autorizaciones pendientes" | **sí** | Agregar los pasos de `dev` y qué permisos necesita el perfil |
| `CONTRATO-DEPLOY-01` | **sí (v3)** | `deploy:prod` y `deploy:web` pasan a recibir el entorno; `samconfig.toml` por entorno; nombre del stack `comparador-{entorno}`. Sin construir todavía (es una unidad aún sin entregar) |
| `infra/template.yaml` | no hoy | Ya usa el parámetro `Entorno` (`/comparador/${Entorno}/...`). RDS, S3 y CloudFront aún no están (entrega 2 de DEPLOY-01) |
| ADR-0002 (RDS free tier) | no (decisión) | El free tier cubre **una** instancia (750 h/mes en total en la cuenta); la decisión de RDS compartido o separado afecta el costo |
| ADR-0003 (RDS público, sin VPC propia) | no | Vale igual para `dev`. RDS necesita la VPC **por defecto**, no una propia |
| ADR-0009 (SAM) y ADR-0010 (Parameter Store por entorno) | no | Ya contemplan el entorno |
| `CLAUDE.md` | no | Restringe solo la infraestructura de **producción** |
| HU-02 y su veredicto | no | HU-02 sigue validándose con la base de pruebas; el cambio solo ofrece otra forma de tenerla |

## 4. Decisiones que debe tomar el humano

Recomendación entre paréntesis.

1. **Cuentas:** ¿misma cuenta con stacks separados, o una cuenta por entorno? (misma cuenta)
2. **Región de `dev`:** ¿`us-east-1` como `prod`, o una región distinta, por ejemplo `us-east-2`?
   (región distinta, con un perfil de AWS por entorno limitado a su región. Cuesta lo mismo: el free
   tier es por cuenta, no por región. Exige que un administrador amplíe la política del perfil y que
   exista una VPC por defecto en esa región)
3. **Base de datos de `dev` dentro del free tier:** ¿una instancia RDS por entorno (la segunda cuesta
   unos 15 USD/mes), una instancia compartida con bases separadas (0 USD, menos aislamiento), o una
   instancia de `dev` que se detiene cuando no se usa? (instancia compartida con bases separadas
   mientras se mantenga el free tier; separar cuando exista un presupuesto)
4. **Alcance de `dev`:** ¿solo API, scraping y RDS, o el stack completo con S3 y CloudFront? (solo
   API, scraping y RDS; la web se prueba con `dev:web` local apuntando a la API de `dev`)
5. **Dónde corren las pruebas de integración:** ¿contra `comparador_test` local (como dice el plan
   hoy) o contra una base `comparador_test` dentro del RDS de `dev`? (el plan hoy dice local; si se
   cambia, la base de pruebas queda expuesta a internet con credenciales de prueba)

## 4b. Decisiones tomadas (2026-12-08)

1. Misma cuenta, stacks separados (`comparador-dev` y `comparador-prod`).
2. Regiones distintas: `dev` en `us-east-2`, `prod` en `us-east-1`, con un perfil por entorno limitado a
   su región.
3. **RDS propio por entorno** (cambia la recomendación de "instancia compartida": dos regiones no
   pueden compartir una instancia). El de `dev` entra en el free tier; el de `prod` se crea al
   desplegar `prod`, y entonces se decide si se paga o se migra (ADR-0002).
4. `dev` despliega solo API, scraping y RDS (sin S3 ni CloudFront).
5. Las pruebas de integración corren contra `comparador_test` en el RDS de `dev` (interpretación del
   LEAD de "nos vamos a la nube"; pendiente de confirmación).

## 5. Qué se haría si se aprueba (orden propuesto, cada acción real con autorización aparte)

1. **LEAD:** actualizar `DEPLOY-PLAN.md` (entornos, release, autorizaciones) y escribir
   `CONTRATO-DEPLOY-01` v3 para aprobación del humano.
2. **Humano (consola AWS, administrador):** ampliar o crear el perfil por entorno; crear la VPC por
   defecto de la región de `dev`; crear el presupuesto de AWS Budgets del plan. Las claves no pasan
   por el chat.
3. **DEV:** construir `DEPLOY-01` (entrega 1: SEC-01, SEC-02, `samconfig.toml`, `.nvmrc`; entrega 2:
   RDS, S3 y CloudFront, scripts `deploy:*`), con contrato y veredicto como HU-01.
4. **Humano:** primer `sam deploy` a `dev`, con el changeset revisado y confirmado. Crea el RDS.
5. **Humano o DEV, con confirmación:** crear los usuarios de base de datos, tomar el snapshot y
   aplicar las migraciones, incluida la de HU-02.
6. **LEAD:** correr `npm run test:integration` contra esa base y completar el veredicto de HU-02.

Mientras esto no esté aprobado y construido, HU-02 puede validarse con una base local, sin esperar a
AWS (decisión del humano pendiente).

## 6. Lo que no cambia

- `prod` sigue siendo `us-east-1`, stack `comparador-prod`, solo desde `main` con etiqueta y con
  confirmación humana del changeset.
- Ningún secreto en el repositorio; el LEAD no despliega ni escribe código o configuración del
  proyecto.
