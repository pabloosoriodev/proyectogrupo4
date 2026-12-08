# Informe TESTER — DEPLOY-01, entrega 1 (secciones A, B, C, E y F)

**Contrato:** `contratos/CONTRATO-DEPLOY-01.md` **v3** (Aprobado) · **Rama:** `feature/deploy-01-entrega-1` ·
**Fecha:** 2026-12-08

Pruebas de caja negra sobre la interfaz observable del contrato: permisos de los usuarios en
`comparador_test`, el YAML de `infra/template.yaml` leído con las etiquetas de CloudFormation,
`infra/samconfig.toml`, `.nvmrc`, `.npmrc` y `package.json` (`engines`). No se llama a AWS en
ninguna prueba. No se leyó código del DEV; solo los archivos que el contrato nombra como interfaz.
No se escribieron pruebas de D, G ni H (entrega 2).

## Resumen de estado

| Qué | Resultado |
|---|---|
| Pruebas nuevas | 39 en 4 suites (+5 del arnés) |
| Corrida con el `.env` local y los usuarios ya creados | **`npm run test` y `npm run test:integration` juntos: 22 suites, 259 de 259 pasan** (incluye A5) |
| NO EJECUTADAS | Ninguna en esta corrida. Si faltan los usuarios o las variables `DB_API_*`/`DB_SCRAPER_*`, A1–A4 cortan con `NO EJECUTADA: …` (sin crear nada) |
| NO VERIFICADO | A6, B4, C4 (por revisión), y todo lo que solo se ve en AWS real (ver abajo) |

## Cómo se ejecutan

```
npm run test                                                  # unitarias: plantilla, samconfig, Node
npm run test:integration -- --testPathPatterns deploy01       # A1–A4 contra comparador_test
```

Requisitos de A1–A4: `comparador_test` con los usuarios `comparador_api` y `comparador_scraper`
(los crea el LEAD con `setup-local.sql`, decisión 13) y las cuatro variables `DB_API_USER`,
`DB_API_PASSWORD`, `DB_SCRAPER_USER`, `DB_SCRAPER_PASSWORD` en el `.env` o el entorno. Los procesos
hijos no leen el `.env` (aislamiento de HU-02): cada prueba les entrega sus variables.

Archivos nuevos (rutas del TESTER):

- `tests/fixtures/deploy01/contratoDeploy01.js` — nombres y valores del contrato.
- `tests/helpers/plantillaSam.js` — YAML con `!Ref`, `!Sub`, `!If`… y evaluador de condiciones
  (`AWS::NoValue`); `tests/helpers/tomlMinimo.js` — lector de `samconfig.toml`;
  `tests/helpers/baseDeploy01.js` — conexión con cada usuario.
- `tests/unit/deploy01/{plantilla,samconfig,nodeObligatorio,lectores}.test.js`
- `tests/integration/deploy01/usuariosBase.test.js`
- Ajustes: `tests/helpers/scrapeLocal.js` (`ejecutarScript` para cualquier script de npm),
  `tests/helpers/baseHu01.js` (exporta `configuracionBase`), `tests/fixtures/red.js` (credenciales
  ficticias también para `DB_API_*` y `DB_SCRAPER_*`).

## Caso del contrato → prueba

| Caso | Archivo · prueba | Estado |
|---|---|---|
| A1 | `usuariosBase` · `[A1]`: `SELECT` funciona; `INSERT`, `UPDATE` y `DELETE` fallan con `42501` (en `publicacion` y también en `comercio`) | pasa |
| A2 | `usuariosBase` · `[A2]`: `SELECT`, `INSERT` y `UPDATE` en una transacción que se deshace; `DELETE` en `publicacion` falla con `42501` | pasa |
| A3 | `usuariosBase` · `[A3]`: `CREATE TABLE` como cada usuario falla con `42501` | pasa |
| A4 | `usuariosBase` · `[A4]`: `scrape:local` con `DB_SCRAPER_*` válidas y `DB_USER` inválido guarda; con `DB_SCRAPER_PASSWORD` inválida no guarda; `dev:api` con `DB_API_*` válidas y `DB_USER` inválido responde 200, con `DB_API_PASSWORD` inválida responde 503; `db:check` usa `DB_USER`/`DB_PASSWORD` | pasa |
| A5 | Corrida completa (`npm run test` y `npm run test:integration`); las pruebas de HU-01 y HU-02 ya usan las `DB_SCRAPER_*` y `DB_API_*` | pasa (259/259) |
| A6 | Ver "Por revisión" | NO VERIFICADO |
| B1 | `plantilla` · `[B1]`: ninguna función con `DB_PASSWORD`, `DB_API_PASSWORD` ni `DB_SCRAPER_PASSWORD` (también en `Globals`); sin parámetro `DbPassword` | pasa |
| B2 | `plantilla` · `[B2]`: salud → `/comparador/${Entorno}/db/api`; scraper y orquestador → `/comparador/${Entorno}/db/scraper`; ninguna otra función con otro valor | pasa |
| B3 | `plantilla` · `[B3]`: cada función puede leer su parámetro de credenciales y no el ajeno (ni con comodines) | pasa |
| B4 | Ver "Por revisión" | NO VERIFICADO |
| B5 | `usuariosBase` · `[A4, B5]`: `scrape:local` sin `DB_CREDENTIALS_PARAMETER` y con un endpoint de AWS que no responde termina con código 0 | pasa |
| C1 | `plantilla` · `[C1]`: `ThrottlingRateLimit` y `ThrottlingBurstLimit` desde `ApiThrottlingRateLimit` y `ApiThrottlingBurstLimit` (20 y 40) | pasa |
| C2 | `plantilla` · `[C2]`: los tres parámetros (10, 3 y 1) en `ReservedConcurrentExecutions` de tres funciones distintas | pasa |
| C3 | `plantilla` · `[C3]`: evalúa la condición: con 0 la propiedad queda en `AWS::NoValue`; con otro valor, en el valor | pasa |
| C4 | Ver "Por revisión" | NO VERIFICADO |
| E1 | `samconfig` · `[E1]`: dos entornos; `stack_name`, `region`, `confirm_changeset`, `capabilities`, `resolve_s3`; `parameter_overrides` con `Entorno` correcto, solo parámetros que existen, todos los que no tienen valor por defecto, mismos parámetros en `dev` y `prod` | pasa |
| E2 | `samconfig` · `[E2]`: sin contraseñas, claves ni tokens | pasa |
| F1 | `nodeObligatorio` · `[F1]` | pasa |
| F2 | `nodeObligatorio` · `[F2]` | pasa |
| F3 | `nodeObligatorio` · `[F3]`: `.npmrc` con `engine-strict=true`, y `npm ci --dry-run` en una copia temporal falla con `EBADENGINE` | pasa (con Node 24 / npm 11) |

## Por revisión (no hay prueba automática)

| Caso | Revisión sugerida |
|---|---|
| A6 | El humano ejecuta `db/setup-local.sql` dos veces como `postgres` en `comparador_dev` y `comparador_test`: sin errores y solo cambian contraseñas y permisos. Además, buscar en el archivo que ninguna contraseña esté escrita (todas llegan como variables de `psql`). El TESTER no tiene la contraseña de `postgres` |
| B4 | `.env.example` documenta que el `SecureString` es el JSON `{ "user": "...", "password": "..." }` (y las variables `DB_API_*` y `DB_SCRAPER_*`) |
| C4 | El handler de la salud ejecuta `SELECT 1` en cada petición y no cachea el resultado. Las pruebas de salud de Sprint 0 (base disponible y no disponible) ya lo cubren en parte |

## NO VERIFICADO

- **Plantilla real en AWS** (contrato, "Avisos de contexto"): todo B y C se verificó leyendo el YAML,
  no con un despliegue. `sam validate --lint` es el caso D9 (entrega 2): no se ejecutó.
- **Node 22 / npm 10:** las pruebas corren con Node v24.21.0 / npm 11.19.0. F3 demuestra el rechazo con
  un Node fuera de `engines`; el contrato pide Node 26 / npm 12, que no están en esta máquina. Con
  Node 22.23.4 / npm 10, la prueba `[F3]` del `npm ci` queda `skip`.
- **Lecturas del YAML:** el arnés trae sus propias pruebas (`lectores.test.js`) para las etiquetas de
  CloudFormation, el evaluador de condiciones y el TOML. Las pruebas de B y C se escribieron contra la
  forma del contrato; no se hizo una mutación de la plantilla real para comprobar que fallan.

## Preguntas al LEAD (el contrato no lo dice; no se decidió)

1. **B3, "solo sobre su propio parámetro".** Leído al pie de la letra choca con HU-02 (U3: el
   scraper también lee `/comparador/{entorno}/comercios` y `/comparador/{entorno}/UMBRAL_SIMILITUD`).
   La prueba verifica lo que el contrato permite sin ambigüedad: cada función puede leer su parámetro de
   credenciales y **ninguna** puede leer el de otra, ni por comodines. ¿Es esa la lectura correcta, o
   el scraper no debe tener ningún otro permiso `ssm:GetParameter`?
2. **E1 en la entrega 1.** `HabilitarWeb` y `DbDeletionProtection` (D11 y D12) son parámetros de la
   entrega 2. La prueba los exige distintos por entorno (`false` en `dev`, `true` en `prod`) solo si ya
   están en `samconfig.toml`; la entrega 2 debería volverlos obligatorios.
3. **A5, cantidades.** El contrato habla de 85 pruebas de integración y 22 unitarias; hoy hay más
   (HU-02 y las nuevas). La verificación es "todo en verde", no el número.
