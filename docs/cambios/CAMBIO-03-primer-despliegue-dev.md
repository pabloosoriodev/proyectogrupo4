# CAMBIO-03 — Preparación del primer despliegue a `dev` y perfil `dmc-deploy-dev`

**Pedido:** `/deploy-pass` sobre el proyecto, con el objetivo de desplegar a `dev`
**Fecha del análisis:** 2026-12-09 · **Rama analizada:** `main` en `5a13abc` · **Autor:** LEAD
**Estado:** **Aprobado por el humano el 2026-12-09** (decisiones 1 a 3; ver "Decisiones"). Se actualizó
`DEPLOY-PLAN.md` ("Enmienda 2026-12-09" y "Entorno dev"). No se creó ni se tocó nada en AWS.

## 1. Resumen del cambio

`DEPLOY-PLAN.md` (aprobado el 2026-11-26, enmendado el 2026-12-08 con CAMBIO-02) quedó atrás del
repo: DEPLOY-01 entregas 1 y 2 ya están construidas, HU-03 y HU-04 están en la plantilla, y el
security pass del 2026-12-09 añadió condiciones. Este cambio pone el plan al día, fija el primer
despliegue a `dev` como objetivo y registra el perfil de AWS que se usará.

## 2. Hallazgos de esta sesión (solo lectura, sin llamar a AWS)

- La entrega 3 de DEPLOY-01 (TLS a RDS con verificación del certificado) está en
  `origin/feature/deploy-01-entrega-3` (6 commits, veredicto verde 401/401) **sin PR**. Sin ella la
  conexión real a RDS falla.
- `sam` no está instalado en la máquina; `aws` sí (v2.25.6).
- Node local: v24.21.0; el gate de `deploy:*` exige v22.23.4 (`.nvmrc`).
- No hay etiquetas git `vX.Y.Z` (necesarias solo para `prod`).
- El perfil `dmc-deploy-dev` existe en `aws configure list-profiles`. Su alcance y su región no se
  verificaron (`sts get-caller-identity` pendiente de autorización).
- `AGENT-DEVELOPER-DMC` (perfil de análisis de CAMBIO-02) no se usa para desplegar.
- Los scripts de despliegue no fijan perfil: usan el que esté activo en `AWS_PROFILE`.
- No hay script versionado para crear los usuarios de base de datos en AWS (SEC-06).

## 3. Impacto por pieza

| Pieza | ¿Cambia? | Qué cambia |
|---|---|---|
| `DEPLOY-PLAN.md` — cabecera | **sí** | Estado enmendado el 2026-12-09, con referencia a este documento |
| `DEPLOY-PLAN.md` — "Entorno dev" | **sí** | El perfil de `dev` pasa a ser `dmc-deploy-dev`; `AGENT-DEVELOPER-DMC` queda como perfil de análisis |
| `DEPLOY-PLAN.md` — "Enmienda 2026-12-09" | **sí (nueva)** | Estado real del repo, gates G-A a G-F para `dev`, gates adicionales para `prod`, orden de acciones en `dev` |
| `CONTRATO-DEPLOY-01` | no | Sin cambios; la entrega 3 ya está aprobada |
| `db/setup-aws.sql` | **sí (nuevo, DEV)** | Gate G-F (SEC-06). Requiere contrato y veredicto |
| `infra/template.yaml`, `samconfig.toml`, scripts | no | Sin cambios |
| `SECURITY-REPORT.md` | no | SEC-01, SEC-06 y SEC-07 alimentan los gates, sin cambiar el informe |

## 4. Decisiones tomadas (2026-12-09)

1. Se aprueban las enmiendas propuestas a `DEPLOY-PLAN.md`.
2. El objetivo de esta pasada es el **primer despliegue a `dev`**.
3. El perfil de AWS de `dev` es **`dmc-deploy-dev`**. **Reemplazada el 2026-12-09 (mismo día, humano):**
   el perfil de `dev` es **`AGENT-DEVELOPER-DMC`**. En CAMBIO-02 era de solo lectura y solo RDS en
   `us-east-1`, así que puede necesitar más permisos para desplegar (gate G-D).

## 5. Qué se haría ahora (cada acción real con autorización aparte)

1. **Humano:** abrir y fusionar el PR de `feature/deploy-01-entrega-3` (gate G-A).
2. **Humano:** instalar `sam` (G-B) y activar Node 22.23.4 (G-C).
3. **Humano:** autorizar `aws sts get-caller-identity --profile AGENT-DEVELOPER-DMC` (G-D) y comprobar la
   VPC por defecto de `us-east-2` y la alerta de Budgets (G-E).
4. **DEV:** `db/setup-aws.sql`, con contrato y veredicto (G-F).
5. **Humano:** `npm run deploy:dev` con el perfil activo y el changeset revisado.
6. Resto del orden de acciones de la enmienda (usuarios, snapshot y migraciones, parámetros,
   smoke tests, orquestador).

## 6. Lo que no cambia

- `prod` sigue siendo `us-east-1`, stack `comparador-prod`, solo desde `main` con etiqueta y con
  confirmación humana del changeset.
- Ningún secreto en el repositorio; el LEAD no despliega ni escribe código o configuración del
  proyecto.
