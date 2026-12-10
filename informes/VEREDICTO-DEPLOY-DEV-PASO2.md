# VEREDICTO — Orden de `dev`, paso 2 (usuarios de la base y credenciales)

**Fecha:** 2026-12-10 · **Rama:** `chore/dev-deploy-paso2` · **Documento:** `DEPLOY-PLAN.md` ("Orden de acciones en `dev`")
**Entrega:** DEV `34fdcda` · TESTER: no hubo · **Veredicto: 🟢 VERDE**

## Definition of Done

| Punto | Resultado | Evidencia |
|---|---|---|
| Parámetros de credenciales creados | 🟢 | `ssm describe-parameters` en `us-east-2`: `/comparador/dev/db/api` y `/comparador/dev/db/scraper`, ambos `SecureString`. Valores no leídos |
| Sin secretos en el repo ni en el informe | 🟢 | `grep` del informe: solo menciones de método, ningún valor |
| Usuarios y permisos mínimos (SEC-06) | 🟡 reportado por el DEV | `pg_roles` sin superusuario/`CREATEDB`/`CREATEROLE`; reglas por defecto API `r`, scraper `arw`; `db:check -- --permisos` correcto. El LEAD no se conectó a la base (exigía leer la contraseña maestra) |
| Alcance respetado | 🟢 | No se ejecutó `db:migrate`, snapshot, comercios/umbrales, smoke tests ni orquestador |
| Migraciones no bloqueantes | No aplica | Solo `GRANT`/`REVOKE`; 0 tablas |
| Resiliencia (retries/DLQ) | No aplica | Sin integración nueva |

## Propiedad de rutas

| Commit | Archivos | Resultado |
|---|---|---|
| `34fdcda` `[DEV]` | `informes/DEV-DEPLOY-DEV-PASO2.md` | 🟢 ruta del DEV |

## Decisión del humano (hueco del contrato)

`CONTRATO-DEPLOY-02` no dice dónde guardar la contraseña de `comparador_migraciones`. El DEV no
improvisó. **Se elige no guardarla** (opción a): el paso 3 reaplica `db/setup-aws.sql`, que es
idempotente, con una contraseña nueva pasada solo por entorno a `db:migrate`. Ninguna Lambda la
necesita. No hay contrato v2.2.

## NO VERIFICADO

- Roles y permisos dentro de la base: lo reporta el DEV y no se contrastó con una conexión propia.
- Que `AGENT-DEVELOPER` lea el secreto maestro: lo hizo el DEV con éxito, según su informe.
