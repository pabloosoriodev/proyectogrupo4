# VEREDICTO — dev sin concurrencia reservada (`infra/samconfig.toml`, sección `[dev]`)

**Fecha:** 2026-12-10 · **Rama:** `chore/dev-sin-reserva-concurrencia` · **PR:** #26 · **Contrato:** ninguno (chore de infra de una línea)
**Entregas:** DEV `2ba2d6f` + `33652ae` · TESTER: no hubo · **Veredicto: 🟢 VERDE**

## Qué se decidió y por qué

En `[dev]`, `Health/Productos/Scraper/OrquestadorReservedConcurrency` pasan a `0`. En `template.yaml`
`0` = sin reserva (condiciones `ReservaConcurrencia*`). Motivo: la cuenta AWS nueva tiene cuota total
de 10 ejecuciones concurrentes y no admite reservas (`DEPLOY-PLAN.md`, sección de concurrencia). Con
`0`, la cuota de 10 limita las conexiones a la base y el throttling de la API sigue activo. **Prod no
se toca** (sigue en 10 / 10 / 3 / 1).

## Definition of Done

| Punto | Resultado | Evidencia |
|---|---|---|
| Concurrencia dev = 0 en los 4 parámetros | 🟢 | `tomllib` sobre `samconfig.toml` |
| Prod intacto | 🟢 | 10 / 10 / 3 / 1 |
| `parameter_overrides` bien formado | 🟢 | 27 claves en dev y prod, todas en `Parameters` del template |
| Plantilla válida | 🟢 | `sam validate --config-env dev --lint` (SAM CLI 1.174.1): valid |
| Sin credenciales ni valores fijos nuevos | 🟢 | Solo cambian cuatro valores numéricos |
| Migraciones | No aplica | Sin cambios de base de datos |
| Resiliencia (retries/DLQ) | No aplica | Sin integración nueva |
| Tests y lint | No aplica | Ninguna prueba cubre `samconfig.toml`; el diff no toca código JS |

## Propiedad de rutas

| Commit | Archivos | Resultado |
|---|---|---|
| `2ba2d6f` `[DEV]` | `infra/samconfig.toml` | 🟢 ruta del DEV |
| `33652ae` `[DEV]` | `infra/samconfig.toml` | 🟢 ruta del DEV |

## Devoluciones

**Vuelta 1 de 2 (al DEV, resuelta).** `2ba2d6f` perdió el espacio entre
`OrquestadorReservedConcurrency=0` y `ScrapingScheduleExpression`, así que SAM habría leído
`0ScrapingScheduleExpression=...` y perdido ese parámetro. Causa (informada por el DEV): la herramienta
de edición recortó el espacio final de la cadena de reemplazo. Corregido en `33652ae`.

## Hallazgos de proceso

- El DEV no pudo correr `sam validate` porque `sam` no estaba en el PATH de la sesión (sí estaba
  instalado en `C:\Program Files\Amazon\AWSSAMCLI\bin`). Se agregó al PATH de usuario el 2026-12-10;
  los terminales ya abiertos necesitan reiniciarse.
- El LEAD envió la devolución al DEV solo después de que el humano lo notó, y el pane del LEAD no
  tenía nombre en herdr (ahora es `lead`).
- Riesgo que queda: una edición mal hecha de esa línea no la atrapa ninguna prueba. Si vuelve a pasar,
  conviene una prueba del TESTER que parsee los overrides.

## NO VERIFICADO

Ninguno. Pendiente solo el despliegue real a dev, que no es parte de esta unidad.
