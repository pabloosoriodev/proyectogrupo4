# Informe DEV — DEPLOY-01, entrega 3 (TLS a RDS)

**Rama:** `feature/deploy-01-entrega-3` (desde `main` `0a0d410`) · **Encargo:**
`encargos/ENCARGO-DEV-DEPLOY-01-E3.md` · **Spec:** `contratos/CONTRATO-DEPLOY-01.md` **v3.3**,
sección I (I1–I9; decisiones 20 y 21) · Sin push, sin AWS.
**Entorno:** Node **22.23.4** / npm **10.9.9**. La terminal por defecto arranca con otra versión;
cada comando antepone `nvm\installs\v22.23.4` al PATH y lo comprueba con `node -v`.

## Resultado

Con `DB_SSL=true`, todas las conexiones a PostgreSQL verifican el certificado del servidor
(`rejectUnauthorized: true`, nunca `false`). La CA es la de Amazon RDS (bundle del repositorio) o la
del archivo de `DB_SSL_CA_PATH`. Con `DB_SSL=false`, nada cambia. El bundle viaja dentro de los dos
artefactos.

## Qué se creó o cambió

| Archivo | Cambio | Casos |
|---|---|---|
| `infra/certs/rds-global-bundle.pem` (nuevo) | Bundle global de CA de Amazon RDS. 114 bloques `-----BEGIN CERTIFICATE-----`, ninguna clave privada; LF (el `.gitattributes` `eol=lf` lo conserva) | I1 |
| `shared/src/tls.js` (nuevo) | `buildSslOptions({ ssl, sslCaPath })` devuelve: `false` sin SSL; con SSL, `{ ca, rejectUnauthorized: true }`. La CA sale de `DB_SSL_CA_PATH` (resuelta desde el directorio actual) o del bundle de RDS: primero junto al código empaquetado y, si no, en `infra/certs/`. Si la CA no se puede leer o no tiene certificados PEM, lanza `ConfigError` antes de conectar. Una lectura por archivo y proceso | I2, I3, I6 |
| `shared/src/config.js` | `getDbConnectionConfig()` añade `sslCaPath` (`DB_SSL_CA_PATH`, opcional; vacía = ausente). Llega a todos los componentes, también por `resolveDbConfig` en AWS | I3 |
| `shared/src/db.js` | `buildConnectionConfig` usa `buildSslOptions` en lugar de `ssl: true/false`. Por ahí pasan `createPool` y `createClient`: API (salud y catálogo), orquestador, scraper, `scrape:local`, `db:migrate` y `db:check`. Ningún otro punto crea conexiones (comprobado con búsqueda de `new Pool`/`new Client`/`ssl:`) | I7 |
| `infra/scripts/bundle-api.js`, `bundle-scraper.js` | Copian `infra/certs/rds-global-bundle.pem` a `infra/dist/api` e `infra/dist/scraper` | I8 |
| `.env.example` | Documenta `DB_SSL` (verificación con la CA de RDS) y `DB_SSL_CA_PATH` | I9 |

No hay cambios en la plantilla, la base ni las migraciones.

**Variable nueva:** `DB_SSL_CA_PATH` (opcional). En AWS no hace falta: las funciones reciben
`DB_SSL='true'` (decisión 23) y usan el bundle empaquetado.

## Bundle de CA (I1)

| Dato | Valor |
|---|---|
| URL oficial de AWS | `https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem` |
| Fecha de descarga | 2026-12-08 23:58 UTC (`curl -fsS --proto '=https'`) |
| SHA-256 | `90a6f1a7978a1b1b096dca6c57511ca48d3b8cf052f8e704baf358f34ea2f21b` |
| Tamaño | 174 560 bytes; 114 certificados |

## Verificación (Node 22.23.4 / npm 10.9.9)

| Comando | Resultado |
|---|---|
| Opciones `ssl` en memoria (`buildConnectionConfig`) | `DB_SSL=false` → `false`. `DB_SSL=true` → bundle de RDS (174 560 bytes) con `rejectUnauthorized: true`. Con `DB_SSL_CA_PATH` usa esa CA. Con una ruta inexistente o un archivo sin PEM, `ConfigError` antes de conectar |
| Conexión con `DB_SSL=true` al PostgreSQL local (sin SSL) | Falla con `The server does not support SSL connections`; no se envía ninguna consulta |
| `npm ci` | 0; `node_modules` 427 entradas |
| `npm run build` | 0: `build:api`, `build:scraper`, `sam build` (`Build Succeeded`) y Vite. `node_modules` 427 después (intacto). El `.pem` está en `infra/dist/api`, `infra/dist/scraper` y en `HealthFunction`, `ProductosFunction`, `OrquestadorFunction` y `ScraperFunction` de `.aws-sam/build`, con el mismo SHA-256 |
| Handler empaquetado (`infra/dist/api/health.js`) con `DB_SSL=true` | Encuentra la CA junto a sí e intenta TLS; el servidor local lo rechaza (`503`, `The server does not support SSL connections`) |
| `npx eslint .` / `npx prettier --check .` | 0 / 0 |
| `npm run test` | 0; 11 suites, 105 pasadas, 1 omitida |
| `npm run test:integration` (`DB_NAME=comparador_test`, `DB_SSL=false`) | Las 2 últimas corridas completas: 0, 23 suites, **363 pasadas** (ver incidencias) |
| `sam validate --lint --template-file infra/template.yaml` | 0 |

No se ejecutó nada contra AWS (`aws`, `sam deploy` o `sam sync`). Las pruebas del TESTER se
ejecutaron porque lo pide el encargo; no las leí.

## Incidencias

1. **Base local sin la migración de HU-03.** La primera corrida de integración falló en 15 suites:
   `comparador_dev` y `comparador_test` llegaban solo hasta `1796700000000_producto-grupo`, sin
   `categoria` ni `unaccent`. Se lo informé al LEAD sin tocar la base. Con autorización del humano,
   el LEAD hizo tres cosas:
   - creó `unaccent` como `postgres`;
   - aplicó `1796800000000_categoria-busqueda`;
   - volvió a ejecutar `setup-local.sql` en las dos bases.
   
   Yo lo comprobé solo con lectura: 4 migraciones y `pg_trgm, plpgsql, unaccent` en las dos.
2. **Integración intermitente.** Con la base ya migrada hubo cuatro corridas completas:
   - 1.ª: 4 fallos en 3 suites;
   - 2.ª: 6 fallos en 1 suite;
   - 3.ª y 4.ª: 363/363 en verde.
   
   Los fallos cambian entre corridas. Los mensajes (filas de otra suite en el mismo comercio, una
   llave foránea `publicacion_comercio_id_fkey` al limpiar) apuntan a suites que comparten datos en
   `comparador_test`. No apuntan al código. Con `DB_SSL=false` la opción `ssl` sigue siendo
   `false`, igual que antes. Queda para que el LEAD lo traslade al TESTER.

## Pendiente o NO VERIFICADO

- **I4 e I5** (servidor con certificado ajeno o válido): necesitan un servidor TLS propio, que
  prepara el TESTER con `DB_SSL_CA_PATH`. Por mi parte solo se probó que la CA configurada llega a
  `pg` con `rejectUnauthorized: true`.
- **Conexión real a RDS:** NO VERIFICADA hasta el despliegue. Tampoco se verificó que el hostname
  del endpoint coincida con el certificado (pg aplica `checkServerIdentity` por defecto).
- **Caducidad del bundle:** AWS rota las CA de RDS. Hay que volver a descargar el bundle cuando AWS
  lo anuncie y actualizar el SHA-256.
- **`npm audit` de desarrollo:** siguen los 3 avisos (`cross-spawn`, `ws`, `minimatch`), fuera de
  esta entrega.
