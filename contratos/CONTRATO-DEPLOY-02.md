# CONTRATO — DEPLOY-02 Usuarios de base de datos en AWS (`db/setup-aws.sql`)

**Tipo:** Feature
**Versión:** v2.1
**Estado:** Aprobado (v2, 2026-12-09, humano; decisiones 1 a 7). v2.1: aclaración de la decisión 6 (LEAD)
**Origen:** gate **G-F** de `DEPLOY-PLAN.md` ("Enmienda 2026-12-09"); `SECURITY-REPORT.md` **SEC-06**;
[`docs/cambios/CAMBIO-03-primer-despliegue-dev.md`](../docs/cambios/CAMBIO-03-primer-despliegue-dev.md) §5 punto 4.

**Alcance:** deja versionado el script que crea los usuarios de PostgreSQL y sus permisos en el RDS de
`dev` (y, después, de `prod`). **No lo ejecuta contra AWS**: eso lo hace el humano, con autorización
aparte (paso 2 del orden de acciones en `dev`). Las pruebas corren contra el PostgreSQL local.

---

## Paquete de contexto

| Fuente | Por qué entra |
|---|---|
| `DEPLOY-PLAN.md` G-F, "Data & Migrations" (primera puesta en marcha), "Orden de acciones en dev" | Define qué usuarios se crean, con qué usuario y en qué orden |
| `SECURITY-REPORT.md` SEC-06 | Pide el script versionado, `FOR ROLE comparador_migraciones` y una verificación con `has_table_privilege` |
| `db/setup-local.sql` | Fuente de los `GRANT` mínimos y de los `ALTER DEFAULT PRIVILEGES` que hay que replicar |
| `CONTRATO-DEPLOY-01.md` §A, decisiones 2 y 13 | Permisos por usuario (A1–A3, A6); en local `comparador_app` es dueño y usuario de migraciones |
| ADR-0003 | Usuarios por componente; la API solo lee; RDS expuesto con SSL obligatorio |
| ADR-0010 | Las credenciales viven en Parameter Store `/comparador/<entorno>/db/<componente>` |
| `infra/template.yaml` (`DbName`, `DbMasterUsername`) | Nombre de la base y usuario maestro (`comparador_admin` por defecto) |
| `CLAUDE.md` §4, §8, §9 | Sin secretos en archivos; migraciones no bloqueantes y revisadas; rutas de cada rol |

## Interfaz observable

1. **El archivo `db/setup-aws.sql`**, ejecutado con `psql` como usuario maestro (`comparador_admin`),
   con las contraseñas como variables de `psql`.
2. **Los permisos resultantes** en la base: qué puede hacer cada usuario (se observa con consultas y
   con `has_table_privilege`).
3. **`npm run db:check -- --permisos`** (verificación de SEC-06): valida los permisos efectivos. Ver decisión 5.

Las pruebas lo ejecutan contra el PostgreSQL 16 local, **simulando el usuario maestro** con un rol
`CREATEROLE CREATEDB` **sin** superusuario (decisión 6). Nunca se llama a AWS.

## Comportamiento

### A. El script y sus entradas

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| A1 Contraseñas por variable | Ejecutar con `-v api_password=… -v scraper_password=… -v migraciones_password=…` | Crea o actualiza los tres usuarios; **ninguna contraseña aparece en el archivo** | SEC-06; patrón de `setup-local.sql` |
| A2 Falta una variable | Omitir cualquiera de las tres | Imprime `Falta la contrasena: ejecuta psql con -v <nombre>=<…>` y **sale sin cambiar nada** (mismo patrón que `setup-local.sql`) | `setup-local.sql:25-39` |
| A3 Base elegible | `-v db_name=comparador_test` | Aplica todo sobre esa base. Por defecto, `comparador_dev` | `setup-local.sql:40-43` |
| A4 Idempotente | Ejecutarlo dos veces | Sin errores; solo actualiza contraseñas y permisos | CONTRATO-DEPLOY-01 A6 |
| A5 Se detiene ante errores | Cualquier sentencia falla | `ON_ERROR_STOP`: código de salida distinto de 0 | `setup-local.sql:23` |
| A6 No crea la base | La base ya existe (la crea RDS con `DBName`) | El script **no** ejecuta `CREATE DATABASE comparador_dev`. Si `db_name` no existe, falla con mensaje claro | `infra/template.yaml:161`; DEPLOY-PLAN |

### B. Usuarios y permisos

| Usuario | Permisos sobre las tablas del esquema `public` | Origen |
|---|---|---|
| `comparador_api` | Solo `SELECT` | ADR-0003; DEPLOY-01 A1 |
| `comparador_scraper` | `SELECT`, `INSERT`, `UPDATE` (no `DELETE`) | ADR-0003; DEPLOY-01 A2 |
| `comparador_migraciones` | Dueño de las tablas que crea; `CREATE` en `public`; usa `db:migrate` | DEPLOY-PLAN; SEC-06 |

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| B1 API solo lee | Como `comparador_api`: `SELECT` y luego `INSERT`, `UPDATE`, `DELETE` en `publicacion` | `SELECT` funciona; las otras tres fallan con `42501` | DEPLOY-01 A1 |
| B2 Scraper escribe | Como `comparador_scraper`: `SELECT`, `INSERT`, `UPDATE` en `comercio` y `publicacion`; `DELETE` en `publicacion` | Los tres primeros funcionan; `DELETE` falla con `42501` | DEPLOY-01 A2 |
| B3 Nadie más cambia el esquema | Como `comparador_api` o `comparador_scraper`: `CREATE TABLE x (id int)` | Falla con `42501` | DEPLOY-01 A3 |
| B4 Tabla nueva queda legible | Como `comparador_migraciones`: `CREATE TABLE nueva (id int)` | `comparador_api` puede `SELECT`; `comparador_scraper` puede `SELECT`, `INSERT`, `UPDATE`; ninguno puede `DELETE` ni `INSERT` (la API) | SEC-06 "Suggested verification" |
| B5 `pgmigrations` protegida | Tras la primera migración, volver a ejecutar el script | `comparador_api` y `comparador_scraper` **sin ningún permiso** sobre `pgmigrations` | `setup-local.sql:89-92` |
| B6 Se quitan permisos de más | Dar `INSERT` a `comparador_api` a mano y volver a ejecutar | Queda otra vez solo con `SELECT` | `setup-local.sql:76-79` |
| B7 Migraciones puede migrar | Como `comparador_migraciones`: `npm run db:migrate` contra la base | Las 5 migraciones existentes se aplican | DEPLOY-PLAN "Data & Migrations" |
| B8 Sin superusuario | Revisión de los atributos de los tres roles | Ninguno es `SUPERUSER`, `CREATEDB` ni `CREATEROLE` | ADR-0003; mínimo privilegio |
| B9 Default privileges por el rol correcto | Revisión de `pg_default_acl` | Las reglas por defecto son `FOR ROLE comparador_migraciones` (**no** `comparador_app`) | SEC-06 "Evidence" |

### C. Verificación (SEC-06)

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| C1 Verificación de permisos | Ejecutar la verificación (decisión 5) contra una base bien configurada | Código 0; confirma con `has_table_privilege` los permisos de B1–B3 para todas las tablas de `public` salvo `pgmigrations` | SEC-06 |
| C2 Detecta desviaciones | Dar `INSERT` a `comparador_api` y ejecutar la verificación | Código distinto de 0 y mensaje que nombra el usuario, la tabla y el permiso de más | SEC-06 |

## Nombres que no se negocian

| Tipo | Valor exacto |
|---|---|
| Archivo | `db/setup-aws.sql` |
| Usuarios | `comparador_api`, `comparador_scraper`, `comparador_migraciones` |
| Variables de `psql` | `api_password`, `scraper_password`, `migraciones_password`, `db_name` |
| Base por defecto | `comparador_dev` |
| Mensaje de variable faltante | `Falta la contrasena: ejecuta psql con -v <variable>=<valor>` |
| Parámetros de credenciales (documentados, no creados aquí) | `/comparador/<entorno>/db/api`, `/comparador/<entorno>/db/scraper` |

## Rutas de cada rol

| Rol | Rutas | Origen |
|---|---|---|
| TESTER | `tests/**`, `tests/fixtures/**`, `informes/TESTER-*.md` | `CLAUDE.md` "Propiedad de rutas" |
| DEV | `db/setup-aws.sql`, `db/**`, `.env.example`, `informes/DEV-*.md` | `CLAUDE.md` "Propiedad de rutas" |
| LEAD / humano | `DEPLOY-PLAN.md`, `contratos/**`, `docs/**` | `CLAUDE.md` |

## Avisos de contexto

- **Discrepancia a resolver (decisión 1):** en local el usuario de migraciones es `comparador_app`
  (dueño de la base); en AWS el plan y SEC-06 hablan de `comparador_migraciones`. Los nombres de
  `.env.example` (`DB_USER=comparador_app`) y `setup-local.sql` **no cambian** salvo que el humano
  lo decida.
- **RDS no da superusuario.** `comparador_admin` es `rds_superuser`, no `postgres`: puede crear roles
  y otorgar permisos, pero la base nace con el maestro como dueño. Ver decisión 2.
- **Deuda (`DEUDA.md`):** no existe.

## Decisiones propuestas (no venían en la tarea)

| # | Decisión | Por qué hace falta | Estado |
|---|---|---|---|
| 1 | En AWS el usuario de migraciones es **`comparador_migraciones`** y es el **dueño** de las tablas; el script no usa `comparador_app`. En local no cambia nada | DEPLOY-PLAN y SEC-06 lo nombran así; evita arrastrar el nombre local | Aprobada (humano, 2026-12-09) |
| 2 | El script transfiere la propiedad de la base y del esquema `public` a `comparador_migraciones` (`ALTER DATABASE … OWNER`, `ALTER SCHEMA public OWNER`), y revoca `CREATE` en `public` a `PUBLIC` | La base la crea RDS con el maestro como dueño; sin esto las tablas serían del maestro y los `DEFAULT PRIVILEGES` no aplicarían | Aprobada (humano, 2026-12-09) |
| 3 | El script usa `\connect :db_name` y requiere que la base exista (A6); no la crea. **`comparador_test` la crea el humano a mano** (`CREATE DATABASE`, como administrador) tras el primer despliegue y antes de ejecutar el script con `-v db_name=comparador_test` | La plantilla solo crea `DBName`; el script no debe poder crear bases (en `prod` no se quiere) | Aprobada (humano, 2026-12-09) |
| 4 | `comparador_test` en el RDS de `dev` se prepara con **el mismo script** y `-v db_name=comparador_test` | CAMBIO-02 decisión 5 | Aprobada (humano, 2026-12-09) |
| 5 | La verificación C1/C2 es un **modo nuevo de `db:check`**: `npm run db:check -- --permisos`. El contrato fija el comportamiento; el DEV decide la estructura interna | SEC-06 lo pide; el contrato no impone la estructura | Aprobada (humano, 2026-12-09) |
| 6 | En las pruebas el "maestro" se simula con un rol `CREATEROLE CREATEDB` sin superusuario (los atributos del usuario maestro de RDS; `ALTER DATABASE … OWNER` exige `CREATEDB`), para detectar permisos que RDS no concede | Local se ejecuta como `postgres`, que puede todo y escondería fallos en RDS | Aprobada (humano, 2026-12-09); aclarada en v2.1 (`CREATEDB`) |
| 7 | **No** se crea `comparador_app` en AWS | Un usuario menos con privilegios de dueño | Aprobada (humano, 2026-12-09) |

## Fuera del contrato (decide el DEV)

- Estructura interna del script, orden de las sentencias (siempre que se cumpla B), forma de la
  verificación (decisión 5), nombres de funciones y de pruebas auxiliares.
- Cómo se simula el maestro en las pruebas, mientras cumpla la decisión 6.

## Preguntas abiertas para el humano

Ninguna. Respondidas el 2026-12-09 (humano: "sí a todo 1, 2, 3 y 4", con las recomendaciones del LEAD):
1. `comparador_migraciones` dueño en AWS, sin `comparador_app` (decisiones 1 y 7).
2. Traspaso de la base y del esquema `public` (decisión 2).
3. `comparador_test` la crea el humano a mano (decisiones 3 y 4).
4. Verificación como modo de `db:check` (decisión 5).
5. Perfil de AWS: `AGENT-DEVELOPER-DMC`.

## Changelog

| Versión | Fecha | Cambio | Motivo | Aprobado por |
|---|---|---|---|---|
| v1 | 2026-12-09 | Versión inicial | Gate G-F de `DEPLOY-PLAN.md` (SEC-06) | Pendiente (reemplazada por v2) |
| v2 | 2026-12-09 | Decisiones 1 a 7 aprobadas; decisión 3 fija que el humano crea `comparador_test`; decisión 5 fija `db:check -- --permisos` | Respuestas del humano a las preguntas 1 a 4 | Humano |
| v2.1 | 2026-12-09 | Decisión 6: el maestro simulado es `CREATEROLE CREATEDB` sin superusuario. Aviso: si otro maestro creó antes los roles, `ALTER ROLE` falla en PG16 (no ocurre en AWS, un solo maestro); las pruebas deben usar un único maestro | Pregunta 1 y 2 del DEV (`informes/DEV-DEPLOY-02.md`): `ALTER DATABASE OWNER` exige `CREATEDB`, y RDS lo concede al maestro | LEAD (aclaración técnica; no cambia el comportamiento observable) |
