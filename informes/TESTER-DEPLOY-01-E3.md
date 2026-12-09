# Informe TESTER — DEPLOY-01, entrega 3 (TLS a RDS)

**Rol:** TESTER · **Fecha:** 2026-12-08 · **Rama:** `feature/deploy-01-entrega-3`
**Spec:** `contratos/CONTRATO-DEPLOY-01.md` **v3.3**, sección I (I1–I9, decisiones 20 y 21)
**Encargo:** `encargos/ENCARGO-TESTER-DEPLOY-01-E3.md`

## Entorno

- `node -v` → **`v22.23.4`** (el que exige el contrato). npm, Jest 30.5.2 y `pg` del `package-lock`.
- PostgreSQL 16 nativo, `comparador_test`, **sin SSL**. No se cambió su configuración ni se crearon
  tablas, roles ni extensiones. `comparador_dev` no se tocó.
- Nunca se llamó a AWS: `DB_CREDENTIALS_PARAMETER` se quita del entorno y `AWS_ENDPOINT_URL` apunta a
  un puerto cerrado.
- Las pruebas corrieron contra el código **en curso del DEV** (sus cambios sin commit en
  `shared/`, `infra/scripts/`, `infra/certs/` y `.env.example` estaban en la carpeta). El veredicto
  debe volver a correrlas sobre el commit de la ENTREGA DEV.

## Resultados

| Comando (Node 22.23.4) | Resultado |
|---|---|
| `npm run test` | Código 0: 12 suites, 111 pasan y 1 se omite (ya estaba omitida); incluye I1, I9 y la autoprueba del arnés (10 pruebas nuevas) |
| Pruebas de la entrega 3 en `npm run test:integration` | **20 de 20 en verde**: `tlsRds.test.js` 18 (I2–I7) y `artefactosTls.test.js` 2 (I8) |
| `npm run test:integration` completo | 2.ª corrida: **358 de 363**. Las 5 fallas son de `hu02/agrupacion.test.js` (G8, G9b, G9c…) |
| `hu02/agrupacion.test.js` sola, dos veces | 1.ª: 4 fallas (con la otra corrida activa); 2.ª: **33 de 33** |
| `npm run lint` | Código 0 |

**Sobre las fallas de `hu02/agrupacion`:** no son de la sección I. Una de ellas es un error de llave
foránea al limpiar `comparador_test` (`publicacion_comercio_id_fkey`), y durante la corrida había
**otra corrida de Jest de integración de otra sesión** usando la misma base. Repetida sola, la segunda vez
pasó entera. La 1.ª corrida completa (147 fallas) coincidió con la actualización de
`comparador_test` que hizo el LEAD (migración de HU-03); todas las suites que empezaron después
pasaron. **El veredicto debe correr la integración sin otra corrida en paralelo.**

## Cómo se prueba (caja negra)

- **Servidor PostgreSQL falso con TLS** (`tests/helpers/postgresTlsFalso.js`): responde `S` al
  `SSLRequest`, negocia TLS con un certificado de prueba y registra por conexión el primer mensaje,
  si el `StartupMessage` llegó por TLS, con qué usuario y qué consultas. Solo responde `SELECT 1`;
  cualquier otra consulta recibe un error, así que ningún comando migra ni escribe nada.
- **CA y certificados de prueba propios** en `tests/fixtures/deploy01/tls/` (CA A, CA B y un
  certificado de servidor firmado por cada una, válidos para `127.0.0.1` y `localhost`). Se
  regeneran con `MSYS_NO_PATHCONV=1 sh tests/fixtures/deploy01/tls/regenerar.sh`. Sus claves
  privadas solo se usan en las pruebas.
- **Cómo se ve "certificado rechazado":** el cliente abre con `SSLRequest`, el servidor negocia TLS y
  el cliente cierra **sin mandar el `StartupMessage` ni ninguna consulta**. El caso I5 corre el mismo
  comando con la misma configuración salvo la CA, y ahí sí se conecta: la diferencia es el
  certificado.
- **Autoprueba del arnés** (`tests/unit/deploy01/postgresTlsFalso.test.js`): con el cliente `pg` y
  `rejectUnauthorized: true`, la CA correcta conecta y `SELECT 1` → 1; otra CA falla con un error de
  certificado y el servidor no recibe inicio ni consultas.
- Cada proceso recibe un usuario ficticio distinto por pareja de variables (`DB_API_USER` =
  `tester_api`, `DB_SCRAPER_USER` = `tester_scraper`, `DB_USER` = `tester_migraciones`), para ver qué
  pareja usó (A4). Se quitan `DATABASE_URL`, `PG*`, `NODE_TLS_REJECT_UNAUTHORIZED` y
  `NODE_EXTRA_CA_CERTS`, para que el resultado dependa solo de `DB_SSL` y `DB_SSL_CA_PATH`.

## Caso del contrato → prueba

| Caso | Prueba | Archivo |
|---|---|---|
| I1 Bundle en el repo | Existe y no está vacío; solo bloques `-----BEGIN CERTIFICATE-----` y nada fuera de ellos; ninguna `PRIVATE KEY`; cada bloque es un X.509 de CA con `Amazon RDS` en el sujeto | `tests/unit/deploy01/bundleRds.test.js` |
| I2 Verificación activa | `DB_SSL=true` sin `DB_SSL_CA_PATH`, servidor con certificado de la CA A (que no es de RDS): los 4 clientes lo rechazan (sin inicio ni consultas); salud ≠ 200; `db:migrate` y `db:check` con código ≠ 0 | `tests/integration/deploy01/tlsRds.test.js` |
| I3 CA alternativa | `DB_SSL_CA_PATH` = CA A: con ella se acepta el servidor A (I5) y se rechaza el B (I4) | `tlsRds.test.js` |
| I4 Certificado ajeno | `DB_SSL_CA_PATH` = CA A, servidor firmado por la CA B: los 4 clientes fallan, el servidor no recibe inicio ni consultas, y la salida del programa (o su DLQ) contiene un error de certificado | `tlsRds.test.js` |
| I5 Certificado válido | `DB_SSL_CA_PATH` = CA A, servidor firmado por la CA A: los 4 clientes envían el `StartupMessage` **por TLS** con su usuario; la API responde la salud 200 y el servidor recibió `SELECT 1` | `tlsRds.test.js` |
| I6 Sin SSL en local | `DB_SSL=false`: los 4 clientes abren con `StartupMessage` (sin `SSLRequest`) aunque el servidor ofrezca TLS. Contra `comparador_test` real sin SSL: salud 200 y `db:check` con código 0 | `tlsRds.test.js` |
| I7 Todos los clientes | I2–I6 se repiten para `npm run dev:api`, `npm run scrape:local` (orquestador + scraper, HU-01 A), `npm run db:migrate` y `npm run db:check` | `tlsRds.test.js` |
| I8 En el artefacto | `npm run build:api` y `npm run build:scraper` terminan con código 0, y cada uno de los 114 certificados del bundle aparece en la carpeta del artefacto (como archivo, como PEM embebido o como el bundle entero en base64) | `tests/integration/deploy01/artefactosTls.test.js` |
| I9 Documentado | `.env.example` tiene `DB_SSL=` y `DB_SSL_CA_PATH=` (activas o comentadas) | `bundleRds.test.js` |

## Cómo se ejecutan

Con Node 22.23.4:

```text
npm run test               # I1, I9 y la autoprueba del arnés (proyecto unit)
npm run test:integration   # I2–I8 (proyecto integration)
```

I6 con base real necesita `comparador_test` y las variables `DB_API_*` del `.env`. Si faltan, la
suite lo dice con `NO EJECUTADA` en vez de fallar en silencio.

## NO VERIFICADO / NO EJECUTADO

1. **I2, mitad positiva:** se verifica que con `DB_SSL=true` y sin `DB_SSL_CA_PATH` la verificación
   sigue activa y rechaza una CA que no es de RDS. Que el bundle del repo **acepte** un certificado
   real de RDS solo se ve contra un RDS: queda **NO VERIFICADO** hasta el primer despliegue
   (contrato, "Sin despliegue").
2. **I1, procedencia:** la URL oficial de AWS, la fecha y el SHA-256 van en el informe del DEV, que
   es ruta del DEV y no leo. Lo comprueba el LEAD.
3. **I7, orquestador por separado:** en local, el orquestador solo tiene un comando público,
   `npm run scrape:local`, que lo corre junto con el scraper (HU-01 A). Se prueba por ahí; el handler
   de la Lambda del orquestador no se invoca suelto, porque haría falta leer el código del DEV o
   llamar a SQS.
4. **I8, alcance:** la prueba revisa la carpeta entera donde escribe cada build (`infra/dist/api` e
   `infra/dist/scraper` en esta corrida). Un bundle que hubiera quedado de un build anterior en esa
   misma carpeta también contaría. El `sam build` que empaqueta esas carpetas no se ejecutó aquí
   (ya lo cubre el gate G5 y el contrato pide `build:api` y `build:scraper`).
5. **Verificación del nombre del host:** el contrato no la pide aparte. Los certificados de prueba
   valen para `127.0.0.1` y `localhost`, así que no se probó un certificado de otra CA con el nombre
   equivocado.

## Preguntas para el LEAD

Ninguna que bloquee. El punto 3 queda a su criterio: si quiere el orquestador probado aparte, el
contrato tendría que nombrar su punto de entrada local.

## Archivos (solo rutas TESTER)

- `tests/fixtures/deploy01/contratoDeploy01.js`: nombres de la sección I.
- `tests/fixtures/deploy01/certificadosPrueba.js` y `tests/fixtures/deploy01/tls/` (CA A, CA B,
  certificados de servidor y `regenerar.sh`).
- `tests/helpers/postgresTlsFalso.js`: servidor PostgreSQL falso con TLS.
- `tests/unit/deploy01/postgresTlsFalso.test.js` (arnés) y `tests/unit/deploy01/bundleRds.test.js`
  (I1, I9).
- `tests/integration/deploy01/tlsRds.test.js` (I2–I7) y `tests/integration/deploy01/artefactosTls.test.js` (I8).
