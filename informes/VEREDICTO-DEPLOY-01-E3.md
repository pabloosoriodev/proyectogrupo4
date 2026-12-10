# Veredicto — DEPLOY-01, entrega 3 (sección I, conexión TLS a RDS)

**Fecha:** 2026-12-09 · **LEAD** · **Rama:** `feature/deploy-01-entrega-3` (base `main` `0a0d410`, HEAD `46ed1c5`)
**Spec:** `contratos/CONTRATO-DEPLOY-01.md` **v3.3** (decisiones 20 y 21; aprobado por el humano el 2026-12-08)
**Entregas:**
- TESTER `4d1ce5e` — `informes/TESTER-DEPLOY-01-E3.md`
- DEV `46ed1c5` — `informes/DEV-DEPLOY-01-E3.md`

## Resultado

**🟢 Cumple (vuelta 1).** Los 9 casos de la sección I están en verde, por prueba o por revisión. No hubo
devoluciones. Queda **NO VERIFICADO** la conexión real a un RDS, que se verá en el primer
despliegue.

## Cómo se verificó

- Todo con **Node 22.23.4 / npm 10.9.9** y SAM CLI 1.170.0.
- Se usó un **clon limpio de la rama fuera de OneDrive**, sin `infra/dist` previo. Así el caso I8 no
  puede pasar por un artefacto viejo.
- La integración se ejecutó **una sola vez y sin otras corridas en paralelo** contra `comparador_test`.
  Antes se pidió al TESTER y al DEV que no usaran la base.

| Comando | Resultado |
|---|---|
| `npm ci` | código 0 |
| `npm run lint` | código 0 |
| `npm run test` | código 0 — 12 suites, **111 pasan y 1 omitida** (F3, que solo corre con un Node fuera de `engines`) |
| `npm run test:integration` | código 0 — 23 suites, **363/363** |
| `npm run build` | código 0 |
| `sam validate --lint --template-file infra/template.yaml` | plantilla válida |
| `npm audit --omit=dev --audit-level=high` | código 0 |

**Pruebas intermitentes:** el DEV y el TESTER vieron entre 4 y 6 fallos distintos en algunas corridas.
Pasó porque los dos corrieron la integración **a la vez** contra `comparador_test`, y cada corrida
limpia y siembra la misma base. En la corrida única del LEAD no hubo ningún fallo. Es un riesgo del
arnés de pruebas, no del código (ver "Observaciones").

## Propiedad de rutas

`git log 82bbff9..46ed1c5 --name-only`:

| Commit | Rol | Archivos | ¿Dentro de sus rutas? |
|---|---|---|---|
| `4d1ce5e` | `[TESTER]` | `tests/**`, `informes/TESTER-DEPLOY-01-E3.md` | Sí |
| `46ed1c5` | `[DEV]` | `.env.example`, `infra/certs/rds-global-bundle.pem`, `infra/scripts/bundle-api.js`, `infra/scripts/bundle-scraper.js`, `shared/src/config.js`, `shared/src/db.js`, `shared/src/tls.js`, `informes/DEV-DEPLOY-01-E3.md` | Sí |
| `686d3b2`, `82bbff9` | LEAD | `contratos/CONTRATO-DEPLOY-01.md`, `encargos/**` | Sí |

**Sin hallazgos.**

## Casos de la sección I

| Caso | Resultado | Evidencia |
|---|---|---|
| I1 Bundle en el repo | 🟢 | `infra/certs/rds-global-bundle.pem`: 114 bloques `BEGIN CERTIFICATE` y ningún otro `BEGIN`. SHA-256 calculado por el LEAD: `90a6f1a7978a1b1b096dca6c57511ca48d3b8cf052f8e704baf358f34ea2f21b`, igual al del informe del DEV, que también anota la URL oficial y la fecha. `tests/unit/deploy01/bundleRds.test.js` |
| I2 Verificación activa | 🟢 | `shared/src/tls.js:48-56`: con SSL devuelve `{ ca, rejectUnauthorized: true }`. El único `rejectUnauthorized` del código es `true` (búsqueda en `api`, `shared`, `scraper`, `db` e `infra/scripts`). `tests/integration/deploy01/tlsRds.test.js` |
| I3 CA alternativa | 🟢 | `shared/src/tls.js:52-54` (`DB_SSL_CA_PATH` antes que el bundle); `tlsRds.test.js` |
| I4 Certificado ajeno | 🟢 | `tlsRds.test.js` con el servidor TLS falso (`tests/helpers/postgresTlsFalso.js`): la CA B contra la CA A configurada falla con un error de certificado y no se envía ninguna consulta |
| I5 Certificado válido | 🟢 | `tlsRds.test.js`: la CA A configurada responde `SELECT 1` |
| I6 Sin SSL en local | 🟢 | `shared/src/tls.js:49-51` (`ssl: false`); `tlsRds.test.js`; las 363 pruebas de integración corren con `DB_SSL=false` |
| I7 Todos los clientes | 🟢 | `shared/src/db.js:11-18` (`buildConnectionConfig`), usado por el pool, el cliente y `db/migrate.js:22`. `tlsRds.test.js` repite I2–I6 con `dev:api`, `scrape:local`, `db:migrate` y `db:check` |
| I8 En el artefacto | 🟢 | Clon limpio: tras `npm run build`, el `.pem` está en `infra/dist/api`, `infra/dist/scraper` y en las 4 funciones de `.aws-sam/build` (Health, Orquestador, Productos y Scraper). `tests/integration/deploy01/artefactosTls.test.js` |
| I9 Documentado | 🟢 | `.env.example:28-32` documenta `DB_SSL` y `DB_SSL_CA_PATH` |

## Definition of Done del proyecto (`CLAUDE.md` §12)

| Punto | Resultado | Evidencia |
|---|---|---|
| Resiliencia | 🟢 | Si la CA no se puede leer o no tiene certificados, `tls.js` lanza `ConfigError` antes de conectar, sin intentar una conexión sin verificar. La CA se lee una vez por contenedor |
| Sin valores fijos ni secretos | 🟢 | El nombre del bundle y su ruta relativa son los que fija el contrato (I1). La URL de descarga solo aparece en el informe. Las llaves privadas de prueba no aparecen fuera de `tests/` |
| Migraciones no bloqueantes | 🟢 | Esta entrega no trae migraciones |
| Tests y lint en verde | 🟢 | Tabla "Cómo se verificó" |

## Devoluciones

Ninguna.

## NO VERIFICADO (decisión del humano)

1. **Conexión real a RDS:** que el bundle acepte el certificado real de una instancia RDS (I2 con un
   servidor real). Se verá en el primer despliegue.
2. **El orquestador por separado:** se prueba dentro de `scrape:local`, que usa la misma
   `buildConnectionConfig`.

**Aceptados por el humano el 2026-12-09.** Los dos puntos se verán en el primer despliegue a `dev`.

## Observaciones (no bloquean)

- **Llaves privadas de prueba en el repo:** `tests/fixtures/deploy01/tls/*.key.pem` son de una CA que
  solo existe para las pruebas. `regenerar.sh` lo documenta y no se usan fuera de `tests/`. El escáner
  de secretos de GitHub podría marcarlas; si pasa, se descartan como "usadas en pruebas".
- **Base de pruebas compartida:** dos corridas de integración simultáneas contra `comparador_test` se
  pisan. Mientras no haya aislamiento, se corre una a la vez. Para arreglarlo de fondo haría falta
  una base por corrida o datos que no choquen, y eso es un ítem propio del TESTER.

## Integración con `main` (HU-04)

El 2026-12-09 el LEAD integró `main` (`b8444a6`, HU-04, PR #12) en la rama con el merge `abd6a06`, sin
conflictos. Con autorización del humano, aplicó en `comparador_test` y `comparador_dev` la migración
de HU-04 `1796900000000_publicacion-grupo-idx`, que solo crea un índice con `CONCURRENTLY`. El índice
quedó válido en las dos bases.

Se repitió todo en un clon limpio de `abd6a06`, con Node 22.23.4:

| Comando | Resultado |
|---|---|
| `npm ci`, `npm run lint`, `npm run build`, `sam validate --lint`, `npm audit --omit=dev` | código 0 |
| `npm run test` | 14 suites, **141 pasan y 1 omitida** (F3) |
| `npm run test:integration` (una sola corrida) | 24 suites, **401/401** |
| Bundle de RDS en los artefactos | `infra/dist/api`, `infra/dist/scraper` y las 4 funciones (Health, Orquestador, Productos y Scraper) |

La entrega 3 sigue en verde junto con HU-04.
