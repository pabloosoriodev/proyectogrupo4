# VEREDICTO — Orden de `dev`, paso 3 (snapshot y migraciones)

**Fecha:** 2026-12-10 · **Rama:** `chore/dev-deploy-paso3` · **Documento:** `DEPLOY-PLAN.md` ("Orden de acciones en `dev`")
**Entrega:** DEV `742c65d` · TESTER: no hubo · **Veredicto: 🟢 VERDE**

## Definition of Done

| Punto | Resultado | Evidencia |
|---|---|---|
| Snapshot previo a migrar | 🟢 | `rds describe-db-snapshots`: `comparador-dev-pre-migrate-20261210-0218`, `available`, `manual`, instancia `comparador-dev` (corrida del LEAD) |
| Migraciones no bloqueantes (CLAUDE.md §9) | 🟢 | Auditoría previa del LEAD sobre `db/migrations`: `CONCURRENTLY`, FK `NOT VALID` + `VALIDATE`, `DROP` solo en `down`. El DEV reporta 5 migraciones sin bloqueos ni fallos |
| 5 migraciones aplicadas | 🟡 reportado por el DEV | Informe: las 5 en `pgmigrations`. El LEAD no se conectó a la base |
| Cierre de `pgmigrations` a API y scraper | 🟡 reportado por el DEV | Segunda ejecución de `db/setup-aws.sql` + `db:check -- --permisos` correcto, 4 tablas |
| TLS verificado | 🟢 | Informe: `DB_SSL_CA_PATH` con el bundle de RDS (gate G-A) |
| Secretos | 🟢 | Informe sin valores; contraseña de migraciones no guardada (decisión del humano); parámetros de API y scraper sin cambios |
| Alcance respetado | 🟢 | Sin comercios/umbrales, smoke tests, orquestador ni cambios de infra |
| Resiliencia (retries/DLQ) | No aplica | Sin integración nueva |

## Propiedad de rutas

| Commit | Archivos | Resultado |
|---|---|---|
| `742c65d` `[DEV]` | `informes/DEV-DEPLOY-DEV-PASO3.md` | 🟢 ruta del DEV |

## NO VERIFICADO

- Tablas, migraciones registradas y permisos dentro de la base: los reporta el DEV; el LEAD no se
  conectó (exigiría leer la contraseña maestra y reaplicar el script). Se contrastan de forma
  indirecta en el paso 5 (smoke tests contra la API real).
