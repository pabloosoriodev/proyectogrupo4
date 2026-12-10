# Informe DEV — DEPLOY-02 (usuarios de base de datos en AWS)

**Contrato:** `contratos/CONTRATO-DEPLOY-02.md` **v2** · **Rama:** `feature/deploy-02` · **Fecha:** 2026-12-09
**Estado:** script y verificación entregados. **No se tocó AWS** (ni `aws`, ni `sam deploy`, ni `psql` contra el RDS).

## Qué se creó o cambió

| Ruta | Qué hace | Casos |
|---|---|---|
| `db/setup-aws.sql` | Crea o actualiza `comparador_migraciones`, `comparador_api` y `comparador_scraper` (sin SUPERUSER/CREATEDB/CREATEROLE, por defecto). Contraseñas por `-v api_password`, `-v scraper_password`, `-v migraciones_password`; `-v db_name` (por defecto `comparador_dev`). No crea la base: si no existe falla con `La base <x> no existe: ...`. `ON_ERROR_STOP`. Pasa la base y `public` a `comparador_migraciones`; revoca `CREATE` en `public` a `PUBLIC`; `GRANT` mínimos; `ALTER DEFAULT PRIVILEGES FOR ROLE comparador_migraciones`; quita todo sobre `pgmigrations`. `lock_timeout` de 10 s; solo `GRANT/REVOKE`/cambio de dueño | A1–A6, B1–B9 |
| `db/check.js` | Con `--permisos` ejecuta además la verificación de permisos | C1–C2 |
| `db/verificarPermisos.js` | Con `has_table_privilege` revisa, por cada tabla de `public` salvo `pgmigrations`, que la API solo tenga `SELECT` y el scraper `SELECT`/`INSERT`/`UPDATE`, y que ninguno tenga `CREATE` en `public`. Cada desviación sale como error con `usuario`, `tabla` y `permiso` en el mensaje; código 1 | C1–C2 |
| `.env.example` | Solo documenta nombres de variables y el comando; sin valores | — |

Sin dependencias nuevas. Ninguna contraseña en archivos.

## Comandos ejecutados y resultado

Entorno: Node **v22.23.4** (`nvm`), npm 10, PostgreSQL 16 en un contenedor Docker **propio** (`postgres:16`, puerto 55433, ya eliminado) para no tocar los roles del PostgreSQL compartido (55432) que usa el TESTER. El "maestro" fue un rol `CREATEROLE CREATEDB` sin superusuario.

| Prueba | Resultado |
|---|---|
| A2 sin `migraciones_password` | Imprime `Falta la contrasena: ejecuta psql con -v migraciones_password=<valor>`; no cambia nada (código 0, como `setup-local.sql`) |
| A6 `-v db_name=noexiste` | `ERROR: La base noexiste no existe: ...`, código 3 |
| A4/A5 dos ejecuciones seguidas | Sin errores, código 0 |
| B7 `db:migrate` como `comparador_migraciones` | Las 5 migraciones aplicadas |
| B1, B2, B3, B4, B5 | `42501` donde corresponde; tabla nueva legible; `pgmigrations` sin acceso tras volver a ejecutar |
| B6 `GRANT INSERT` a la API y re-ejecutar | `INSERT` vuelve a fallar |
| B8 atributos | Los tres: `rolsuper`, `rolcreatedb`, `rolcreaterole` = `f` |
| B9 `pg_default_acl` | Solo `FOR ROLE comparador_migraciones` |
| Dueños | base: `comparador_migraciones`; `public`: `pg_database_owner` (= dueño de la base) |
| C1 `npm run db:check -- --permisos` | Código 0, `Permisos correctos` |
| C2 tras dar `INSERT` a la API | Código 1: `comparador_api tiene el permiso INSERT de mas sobre la tabla publicacion` |
| `npm run lint` | OK |

## Preguntas para el LEAD

1. **El "maestro" de las pruebas necesita `CREATEDB`.** `ALTER DATABASE ... OWNER TO` exige `CREATEDB` además de poder asumir el rol destino. Con un rol solo `CREATEROLE` falla con `permission denied to change owner of database` (comprobado). En RDS no hay problema (`comparador_admin` es `rds_superuser`, que lo tiene). La decisión 6 dice "`CREATEROLE` sin superusuario"; hay que añadir `CREATEDB` al rol simulado, o dar otra vía. No lo decidí.
2. **Si los roles ya existen creados por otro maestro** (p. ej. dos roles distintos que ejecutan el script en la misma instancia), el segundo no puede hacer `ALTER ROLE` (PG16 exige ser creador con `ADMIN`). No ocurre en AWS (un solo maestro).

## Notas

- Tras `GRANT comparador_migraciones TO CURRENT_USER` el maestro queda como miembro de `comparador_migraciones` (necesario para cambiar el dueño y para `ALTER DEFAULT PRIVILEGES FOR ROLE`).
- La verificación excluye `pgmigrations` (C1). Si se migra y no se vuelve a ejecutar el script, la API puede leerla por los privilegios por defecto (B5): volver a ejecutarlo.

## NO VERIFICADO

- Ejecución contra el RDS real (`rds_superuser`, SSL, `rds.force_ssl`): no se hizo, está prohibido.
- Con PostgreSQL 15 o inferior (el proyecto usa 16).
- Maestro sin `CREATEDB` (falla, ver pregunta 1).
- Las pruebas del TESTER: no las leí ni las ejecuté.
