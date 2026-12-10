# VEREDICTO — DEPLOY-02 (`db/setup-aws.sql` y `db:check -- --permisos`)

**Fecha:** 2026-12-09 · **Rama:** `feature/deploy-02` · **Contrato:** `contratos/CONTRATO-DEPLOY-02.md` v2.1
**Entregas:** DEV `c668d07` · TESTER `08225c6` · **Veredicto: 🟢 VERDE** (con los `NO VERIFICADO` de abajo, para decisión humana)

## Definition of Done

| Punto | Resultado | Evidencia |
|---|---|---|
| Pruebas del TESTER contra el código del DEV | 🟢 | `npm run test:integration -- --testPathPatterns deploy02` con **Node 22.23.4**: 3 suites, 28/28 pasan (corrida del LEAD, no solo el informe) |
| Lint | 🟢 | `npm run lint` (ESLint + Prettier) sin errores, Node 22.23.4 |
| Sin credenciales ni valores fijos | 🟢 | `db/setup-aws.sql` y `db/verificarPermisos.js` sin `PASSWORD '…'` literal (grep); contraseñas por `-v` (A1, probado) |
| Migraciones no bloqueantes (CLAUDE.md §9) | 🟢 | El script solo hace `GRANT`/`REVOKE`/cambio de dueño y fija `lock_timeout = 10s` (`db/setup-aws.sql:60,102`); sin `ALTER TABLE` ni `CREATE INDEX` |
| Cluster local limpio tras las pruebas | 🟢 | Sin roles `deploy02_*`, sin `comparador_migraciones` ni bases `comparador_deploy02_*` en `comparador-pg-test` |
| Resiliencia (retries/DLQ) | No aplica | El entregable es un script SQL y una verificación, sin integración asíncrona |
| Casos A1–A6, B1–B9, C1–C2 | 🟢 | Tabla caso → prueba en `informes/TESTER-DEPLOY-02.md`; 28/28 |
| Suite unitaria completa | 🟡 sin relación | `npm run test`: 126 pasan, 2 fallan en `tests/unit/conexionSsl.test.js`, que pide `npm run dev:api` levantado. Ese archivo no está en este diff; es del entorno |

## Propiedad de rutas

| Commit | Archivos | Resultado |
|---|---|---|
| `08225c6` `[TESTER]` | `tests/**`, `informes/TESTER-DEPLOY-02.md` | 🟢 solo rutas del TESTER |
| `c668d07` `[DEV]` | `db/**`, `.env.example`, `informes/DEV-DEPLOY-02.md` | 🟢 solo rutas del DEV |
| `7c56fcd`, `823d793` `[LEAD]` | `contratos/**`, `docs/**`, `encargos/**`, `DEPLOY-PLAN.md` | 🟢 rutas del LEAD |
| `f452690` (sin prefijo) | `.gitignore` | 🟡 **Hallazgo:** sin prefijo y `.gitignore` es ruta del DEV. Lo hizo el LEAD por **petición expresa del humano** (2026-12-09). Aceptado, sin devolución |

## Devoluciones

Ninguna (vuelta 0). Las dos preguntas del DEV y la observación del TESTER se resolvieron en la v2.1 sin cambiar código ni pruebas.

## Observaciones del TESTER, decididas por el LEAD

1. `public` queda a nombre de `pg_database_owner` (dueño efectivo = dueño de la base, `comparador_migraciones`). **Se acepta**: es el comportamiento de PostgreSQL 15+ y cumple la decisión 2.
2. Casos añadidos por el TESTER (variantes de C2 y "ninguna otra base cambia" en A3): **se aceptan**.
3. El TESTER corrió con Node 24 y usó una base temporal en vez de `comparador_test` (el script cambia el dueño de la base). **Se acepta**; el LEAD repitió la corrida con Node 22.23.4.

## NO VERIFICADO (decisión humana)

1. **Ejecución contra el RDS real** (`rds_superuser`, SSL, `rds.force_ssl`). Se verá en el paso 2 de `dev`, con autorización aparte.
2. **A3, base por defecto `comparador_dev`:** solo comprobada por texto.
3. **A1, creación de `comparador_api` y `comparador_scraper` desde cero:** en el cluster local ya existían; solo se ejercitó la creación de `comparador_migraciones`.
4. **PostgreSQL 15 o inferior.** El proyecto usa 16.
5. **Texto de salida de `db:check -- --permisos` en éxito:** el contrato no lo fija; solo el código 0.
6. **Fallos de `conexionSsl.test.js`:** requieren la API local levantada; no se juzgan aquí.

## Consecuencia para el despliegue

Con este veredicto queda cumplido el gate **G-F**. Siguen abiertos G-A, G-C, G-D (escritura y región) y G-E (Budgets).

## Cierre (2026-12-09)

- **Mergeado a `main`** con el PR #20.
- **Los 6 NO VERIFICADO quedan aceptados por el humano** (confirmado el 2026-12-09). El 1 se verá en el paso 2 del despliegue a `dev`.
- **Hallazgo posterior al veredicto:** el arnés de estas pruebas (`tests/helpers/baseDeploy02.js`) solo funciona con Docker, porque ejecuta `psql` dentro del contenedor `comparador-pg-test`. En la máquina del humano, que usa PostgreSQL 16 nativo, la integración de `main` `fb49185` da **401 en verde y 28 en rojo**. Los 28 son los de `tests/integration/deploy02/`, con `NO EJECUTADA: … spawnSync docker ENOENT`. No es un error del código: el veredicto se dictó en la otra máquina, con Docker.
- **Corrección encargada** al TESTER el 2026-12-09: `encargos/ENCARGO-TESTER-DEPLOY-02-PSQL-NATIVO.md`, en `feature/hu-02-v5`. Pide que el arnés acepte también `psql` nativo, sin cambiar los casos. Se verifica en el veredicto de HU-02 v5.
