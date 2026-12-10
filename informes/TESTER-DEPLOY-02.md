# Informe TESTER — DEPLOY-02 (`db/setup-aws.sql` y `db:check -- --permisos`)

**Contrato:** `contratos/CONTRATO-DEPLOY-02.md` **v2.1** (Aprobado) · **Rama:** `feature/deploy-02` · **Fecha:** 2026-12-09

Pruebas de caja negra: solo se ejecuta el script con `psql` y `npm run db:check -- --permisos`, y se
observan los permisos con `has_table_privilege`, `pg_default_acl`, `pg_roles` y conexiones reales como
cada usuario (`42501`). No se abrió ninguna ruta del DEV (solo se lee el texto de `db/setup-aws.sql`
para A1, A3 y A6, que hablan del archivo). Nunca se llama a AWS.

**Entorno:** Node **v24.21.0** (el encargo pide 22.23.4; estas pruebas no dependen de la versión) ·
PostgreSQL 16.16 del contenedor `comparador-pg-test` (puerto 55432).

## Resumen

| Qué | Resultado |
|---|---|
| Pruebas nuevas | 28 en 3 suites (`tests/integration/deploy02/`) |
| Corrida | **28 pasan** contra `db/setup-aws.sql` y `db/verificarPermisos.js` del commit `c668d07` |
| Hallazgos contra el código | ninguno |
| Cluster tras la corrida | como antes: sin roles ni bases de prueba; contraseñas de API y scraper restauradas desde `.env` |

## Cómo se ejecutan

```
npm run test:integration -- --testPathPatterns deploy02
```

Requiere el contenedor `comparador-pg-test` encendido (`psql` no está en el PATH de esta máquina; se usa
`docker exec`), `DB_API_PASSWORD` y `DB_SCRAPER_PASSWORD` en `.env`, y `db/setup-aws.sql`. Si falta algo,
las suites fallan en `beforeAll` con "NO EJECUTADA: …". El nombre del contenedor se puede cambiar con
`DEPLOY02_CONTENEDOR`.

## Cómo está armado

- **Maestro simulado (decisión 6, v2.1):** rol `deploy02_maestro` con `CREATEROLE CREATEDB`, sin
  superusuario, dueño de la base temporal (como `comparador_admin` en RDS). `postgres` solo prepara y limpia.
  Es el único maestro que ejecuta el script con éxito; `deploy02_sin_permisos` (sin `CREATEROLE`) se usa
  solo en A5 para provocar un error y no crea nada.
- **Base temporal por suite** (`comparador_deploy02_a|b|c`), creada por el maestro. **No se usa
  `comparador_test` ni `comparador_dev`:** el script traspasa la propiedad de la base (decisión 2) y
  dejaría `comparador_test` sin su dueño `comparador_app`, rompiendo las demás pruebas.
- **Roles del cluster:** `comparador_api` y `comparador_scraper` ya existen en el cluster local (los creó
  `setup-local.sql`). Se usan con las contraseñas de `.env` (no cambian), el maestro recibe `ADMIN` sobre
  ellos sin `SET` ni `INHERIT` (en PG16 un maestro distinto del creador no podría hacer `ALTER ROLE`) y al
  terminar se les vuelve a fijar la contraseña de `.env`. `comparador_migraciones` no existe: se crea en la
  prueba y se borra al final (se marca con `COMMENT` para borrarlo aunque una corrida se corte).
- Entrada del script: por la entrada estándar de `psql`, sin `-v ON_ERROR_STOP` desde fuera (A5).

## Caso del contrato → prueba

| Caso | Archivo · prueba | Estado |
|---|---|---|
| A1 | `scriptAws` · crea los tres usuarios, cada uno entra con su contraseña; ninguna contraseña (ni `PASSWORD '…'` literal) en el archivo | pasa |
| A2 | `scriptAws` · una prueba por variable omitida (`api_password`, `scraper_password`, `migraciones_password`): mensaje exacto y foto de roles, contraseñas, dueños, ACL y `pg_default_acl` idéntica | pasa |
| A3 | `scriptAws` · con `-v db_name` la base queda a nombre de `comparador_migraciones` y ninguna otra base cambia de dueño ni ACL; el valor por defecto `comparador_dev` solo se comprueba por texto | pasa (por defecto: parcial) |
| A4 | `scriptAws` · dos ejecuciones sin errores y misma foto; una contraseña nueva entra y la anterior falla con `28P01` | pasa |
| A5 | `scriptAws` · un maestro sin `CREATEROLE` → código ≠ 0 y nada cambia | pasa |
| A6 | `scriptAws` · `db_name` inexistente → código ≠ 0, el mensaje nombra la base y no se crea; sin `CREATE DATABASE` en el archivo (fuera de comentarios) | pasa |
| B1 | `permisosAws` · API: `SELECT` sí; `INSERT`/`UPDATE`/`DELETE` en `publicacion` → `42501` (más `has_table_privilege`) | pasa |
| B2 | `permisosAws` · scraper: `SELECT`/`INSERT`/`UPDATE` en `comercio` y `publicacion` (en transacción que se deshace); `DELETE` → `42501` | pasa |
| B3 | `permisosAws` · `CREATE TABLE` como API y como scraper → `42501` | pasa |
| B4 | `permisosAws` · tabla creada por `comparador_migraciones`: permisos de API y scraper con `has_table_privilege` y operaciones reales | pasa |
| B5 | `permisosAws` · `pgmigrations` tras migrar y volver a ejecutar: API y scraper sin `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES` ni `TRIGGER` | pasa |
| B6 | `permisosAws` · `INSERT` dado a mano a la API desaparece al volver a ejecutar y queda `SELECT` | pasa |
| B7 | `permisosAws` · `npm run db:migrate` como `comparador_migraciones`: 5 filas en `pgmigrations` y todas las tablas son suyas | pasa |
| B8 | `permisosAws` · los tres roles sin `SUPERUSER`, `CREATEDB` ni `CREATEROLE` | pasa |
| B9 | `permisosAws` · `pg_default_acl`: todas las reglas son `FOR ROLE comparador_migraciones`; `comparador_api=r` y `comparador_scraper=arw` | pasa |
| C1 | `verificarPermisos` · base bien configurada → código 0 (con `pgmigrations` sin permisos para API y scraper) | pasa |
| C2 | `verificarPermisos` · `INSERT` de más a la API en `publicacion` → código ≠ 0 y el mensaje contiene `comparador_api`, `publicacion` e `INSERT`; tras reparar vuelve a 0 | pasa |
| C2 (variantes) | `verificarPermisos` · `DELETE` de más al scraper y `SELECT` que falta a la API en `comercio` (se desprenden de B1–B3 y C1) | pasa |

## NO VERIFICADO

- **A3, valor por defecto `comparador_dev`:** solo se comprueba que el texto aparece en el archivo.
  Ejecutarlo sin `db_name` tocaría la base real de desarrollo.
- **A1, crear `comparador_api` y `comparador_scraper` desde cero:** esos roles ya existen en este cluster;
  el camino "crear" solo se ejercita con `comparador_migraciones`. Se cubriría en un cluster vacío.
- **Contra RDS real:** no se ejecuta (fuera de alcance). La simulación local no replica `rds_superuser`.
- **Salida de `db:check -- --permisos` en éxito:** el contrato no fija el texto; solo se verifica el código 0.
- **Cómo se conecta `db:check --permisos` (qué usuario y variables):** el contrato no lo dice. Se ejecuta con
  `DB_USER`/`DB_PASSWORD` de `comparador_migraciones` y también `DB_API_*` y `DB_SCRAPER_*`; con eso funciona.

## Observaciones y preguntas para el LEAD

1. **Dueño del esquema `public` (decisión 2):** tras el script, `public` figura a nombre de
   `pg_database_owner` y no de `comparador_migraciones`. Es el comportamiento por defecto de PostgreSQL 15+ y
   equivale a ser el dueño de la base, que sí es `comparador_migraciones`. La prueba A3 acepta cualquiera de
   los dos. Si el contrato quería el dueño explícito, hay que decirlo en una versión nueva.
2. **Casos añadidos que el contrato no escribe:** las dos variantes de C2 (scraper con `DELETE`, API sin
   `SELECT`) y la comprobación de que ninguna otra base cambia (A3). Si no los quieres, se quitan sin afectar al resto.
3. **Aclaración v2.1:** coincide con lo que ya usaba (maestro `CREATEROLE CREATEDB`). Con `CREATEROLE` sin
   `CREATEDB`, el script falla en `ALTER DATABASE … OWNER` ("permission denied to change owner of database"),
   comprobado a mano contra PostgreSQL 16.
4. **Base de pruebas:** se usa una base temporal y no `comparador_test` (ver "Cómo está armado"). Si prefieres
   `comparador_test`, hay que acordar cómo devolverle el dueño `comparador_app` después de cada corrida.

## Archivos (rutas del TESTER)

`tests/fixtures/deploy02/contratoDeploy02.js`, `tests/helpers/baseDeploy02.js`,
`tests/integration/deploy02/{scriptAws,permisosAws,verificarPermisos}.test.js`, `informes/TESTER-DEPLOY-02.md`.
