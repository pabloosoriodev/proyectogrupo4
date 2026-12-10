# VEREDICTO — Verificación posterior de los NO VERIFICADO de HU-01 a HU-04 (entorno `dev`)

**Fecha:** 2026-12-10 · **Rama:** `chore/verificacion-posterior-hus` · **PR:** #33
**Entregas:** DEV `6387e85` (`informes/DEV-VERIFICACION-CONEXIONES.md`) · TESTER `db831a8` (`informes/TESTER-VERIFICACION-POSTERIOR.md`) · **Veredicto: 🟢 VERDE**

## Definition of Done

| Punto | Resultado | Evidencia |
|---|---|---|
| Pruebas nuevas del TESTER | 🟢 | `migracionIndiceDown.test.js` 2/2 y `scrapingResponsable.test.js` 12/12, corridas por el LEAD (Node 22.23.4, `--runInBand`): 14/14 |
| E2E contra la API real de dev | 🟢 | TESTER 6/6; LEAD 1/1 (web en `localhost:5173` con `VITE_API_URL` de dev) |
| Modo Docker de DEPLOY-02 | 🟡 reportado | TESTER 28/28 con clúster intacto; el LEAD no lo repitió |
| Lint y formato de lo nuevo | 🟢 | `eslint` y `prettier --check` sobre los dos archivos de código, sin errores |
| Conexiones a RDS | 🟡 verificado en parte | DEV: `max_connections` 79, pico de 10 con 20 concurrentes. Las 24 estimadas no son medibles en dev (cuota de 10) |
| Sin secretos | 🟢 | Informes y diff sin credenciales; credencial leída de Parameter Store por variable de entorno |
| Sin cambios de código de producto | 🟢 | El diff toca solo `tests/**` e `informes/**` |
| Resiliencia (retries/DLQ) | No aplica | Sin integración nueva |

## Propiedad de rutas

| Commit | Archivos | Resultado |
|---|---|---|
| `6387e85` `[DEV]` | `informes/DEV-VERIFICACION-CONEXIONES.md` | 🟢 ruta del DEV |
| `db831a8` `[TESTER]` | `tests/e2e/playwright.config.js`, `tests/integration/hu04/migracionIndiceDown.test.js`, `informes/TESTER-VERIFICACION-POSTERIOR.md` | 🟢 rutas del TESTER |
| `c1fc527` y el commit de este veredicto `[LEAD]` | `informes/VEREDICTO-*`, `DEPLOY-PLAN.md` | 🟢 rutas del LEAD |

El TESTER y el DEV trabajaron en el mismo checkout y el commit del TESTER quedó sobre la rama del DEV;
se integraron en esta rama sin conflictos.

## Qué cierra y qué queda

| Cerrado | Abierto |
|---|---|
| HU-03 #1 y HU-04 #1 (navegador real), HU-04 #4 (`down`), HU-02 #3 (Docker), HU-03 y HU-04 #2 (p95), HU-01 #2 en local | HU-01 #1: la DLQ con un fallo forzado (el Scheduler sí disparó solo el 2026-12-10 06:00 Lima; ver `VEREDICTO-HU-01.md`) |
| HU-01 #2 en dev (3 comercios, 0 errores), HU-02 #4, HU-03 y HU-04 #3 (AWS) | HU-01 #2 contra las webs reales y desde la Lambda; HU-01 #3 (`ListPrice`); HU-03 #4 (24 conexiones, solo aritmética) |
| | Calidad de la agrupación con datos reales (diccionarios `marcas`, `terminosGenericos`, `variantes`) |

**Actualización (2026-12-10):** los puntos que esta tabla deja abiertos quedaron resueltos después: el Scheduler y la DLQ
se verificaron en AWS, `ListPrice` y la calidad de la agrupación se midieron, y los cuatro que siguen sin
verificar los aceptó el humano (ver `informes/VEREDICTO-ACEPTACION-NO-VERIFICADOS.md`).

## Hallazgos que requieren decisión del humano

1. **Cuota de Lambda = 10 confirmada** (`get-account-settings`). Con 20 peticiones concurrentes hubo 4 de 92
   respuestas 503 y 37 *throttles*. La API y el scraper compiten por esas 10 ejecuciones, y `prod` tiene el
   mismo límite. Pedir el aumento en Service Quotas.
   **Actualización (2026-12-10):** AWS aprobó el aumento a **1000** ejecuciones concurrentes; este hallazgo
   deja de bloquear `prod`. Falta devolver `dev` a las reservas originales (hoy 0) y repetir la carga.
2. **Red de esta máquina:** ~10 % de las conexiones TCP a API Gateway esperan 10 s (dos IP no responden).
   Probar la demo desde otra red.

## Observaciones

- El TESTER no aisló por qué una corrida de Jest sin `--runInBand` pasó de 3 minutos sin terminar; con
  `--runInBand` tarda 1 s. Queda anotado, sin causa conocida.
- No se corrió el `npm run test:integration` completo: solo las suites citadas.
