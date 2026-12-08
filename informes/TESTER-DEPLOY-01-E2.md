# Informe TESTER — DEPLOY-01, entrega 2 (secciones D, G y H)

**Contrato:** `contratos/CONTRATO-DEPLOY-01.md` **v3.1** (Aprobado); H0 usa además la **v3.2, decisión 22**
(pendiente de aprobación del humano: `deploy:web -- dev`) · **Rama:** `feature/deploy-01-entrega-2` ·
**Fecha:** 2026-12-08

Pruebas de caja negra de D (plantilla y `samconfig.toml`), G (`deploy:dev`, `deploy:prod`) y H
(`deploy:web`). Nunca se llama a AWS. No se abrieron rutas del DEV a propósito; ver la nota sobre la
plantilla en "Observaciones".

**Entorno de ejecución:** Node **v24.21.0** / npm 11.19.0 (el contrato exige 22.23.4). Las pruebas de G y H
no dependen de la versión de Node de la máquina (ver "Cómo funcionan G y H"). `sam` **no** está en el
`PATH` de esta máquina.

## Resumen de estado

| Qué | Resultado |
|---|---|
| Pruebas nuevas | 57: D 25 (`rdsYWeb`), G y H 49 (`scriptsDeploy`), más 6 del arnés y ajustes de E1 y B3 |
| Corrida completa (`unit`, `web` e `integration`) | **25 suites: 339 pasan, 1 `NO EJECUTADA`** (D9) |
| NO EJECUTADA | **D9** `sam validate --lint`: SAM CLI no está en el `PATH` de esta máquina |
| Por revisión | ver más abajo |

## Cómo se ejecutan

```
npm run test                                                      # D: plantilla y samconfig
npm run test:integration -- --testPathPatterns "deploy01"         # G y H (más A4 de la entrega 1)
```

D9 corre sola cuando `sam` está en el `PATH`; si no, se omite (`skip`).

### Cómo funcionan G y H

- Cada caso corre el script en un **clon temporal** del repositorio (en su commit actual) con `git` real,
  donde se prepara la rama, las etiquetas y los cambios sin commit.
- `npm`, `npx`, `sam`, `aws` y `node` son **falsos** y van primero en un `PATH` que **no incluye** la AWS CLI
  real. Registran cada llamada (nombre, argumentos y las variables `AWS_PROFILE` y `VITE_API_URL`).
- El script se ejecuta con el comando que `package.json` define para `npm run <nombre>`, sin pasar por `npm`
  (que antepondría su propia carpeta al `PATH` y saltaría los comandos falsos).
- `process.version` se simula con `NODE_OPTIONS=--require` (`tests/fixtures/deploy01/versionDeNode.js`) y `node -v`
  también responde lo simulado: así G4 vale tanto si el script lee `process.version` como si ejecuta `node -v`,
  y el resto no depende del Node de la máquina.
- El arnés tiene su propia prueba (`arnesDeploy.test.js`) con un script de referencia escrito por el TESTER
  (`scriptReferencia.js`, no es el del DEV).

Archivos nuevos (rutas del TESTER): `tests/helpers/entornoDeploy.js`,
`tests/fixtures/deploy01/{comandoFalso,versionDeNode,scriptReferencia}.js`,
`tests/unit/deploy01/rdsYWeb.test.js`, `tests/integration/deploy01/{scriptsDeploy,arnesDeploy}.test.js`.
Ajustes: `tests/unit/deploy01/samconfig.test.js` (E1 ya exige `HabilitarWeb` y `DbDeletionProtection`, v3.1) y
`tests/unit/deploy01/plantilla.test.js` (B3: el orquestador lee `comercios` y el scraper `UMBRAL_SIMILITUD`, v3.1).

## Caso del contrato → prueba

| Caso | Archivo · prueba | Estado |
|---|---|---|
| D1 | `rdsYWeb` · `[D1]`: motor, versión y clase desde parámetros (`db.t4g.micro`), 20 GB, público, cifrada, 7 días de respaldo, contraseña administrada, `DeletionPolicy` y `UpdateReplacePolicy` = `Snapshot` | pasa |
| D2 | `rdsYWeb` · `[D2]`: `rds.force_ssl` = `1` y la base usa el grupo; las funciones con base reciben `DB_SSL=true` | pasa |
| D3 | `rdsYWeb` · `[D3]`: el grupo de seguridad de la base solo abre TCP 5432 | pasa |
| D4 | `rdsYWeb` · `[D4]`: `DB_HOST` y `DB_PORT` desde `!GetAtt` del `DBInstance`; sin parámetros `DbHost` ni `DbPort` | pasa |
| D5 | `rdsYWeb` · `[D5]`: cuatro bloqueos de acceso público, cifrado por defecto, política solo `s3:GetObject` a CloudFront con `aws:SourceArn` de la distribución | pasa |
| D6 | `rdsYWeb` · `[D6]`: OAC, `redirect-to-https`, `index.html`, errores 403 y 404 → `/index.html` con 200, `PriceClass_100` | pasa |
| D7 | `rdsYWeb` · `[D11, D7]`: con `HabilitarWeb` = `false`, `CORS_ALLOWED_ORIGIN` = `CorsAllowedOrigin` | pasa |
| D8 | `rdsYWeb` · `[D8]`: las cinco salidas | pasa |
| D9 | `rdsYWeb` · `[D9]`: `sam validate --lint --template-file infra/template.yaml` con código 0 | **NO EJECUTADA** (sin `sam`) |
| D10 | `rdsYWeb` · `[D10]`: `Entorno` solo `dev` y `prod`; toda ruta `/comparador/…` y todo nombre propio lleva `${Entorno}` | pasa |
| D11 | `rdsYWeb` · `[D11]`: evalúa la condición con `HabilitarWeb` = `false` y `true`: bucket, distribución, política, OAC y las tres salidas web; `HttpApiUrl` y `DbEndpoint` siempre | pasa |
| D12 | `rdsYWeb` · `[D1, D12]`: `DeletionProtection` sale de `DbDeletionProtection` (`true`/`false`) | pasa |
| D13 | `rdsYWeb` · `[D13]` y `samconfig` (`dev` → `comparador_dev`, `prod` → `comparador_prod`); `comparador_test` no está en la plantilla | pasa |
| E1 (v3.1) | `samconfig` · `HabilitarWeb` y `DbDeletionProtection` obligatorios: `false` y `false` en `dev`, `true` y `true` en `prod` | pasa |
| G1 | `scriptsDeploy` · `[G1]`: `prod` en rama distinta de `main` se bloquea y nombra la rama; en `dev` cualquier rama vale | pasa |
| G2 | `[G2]` (los dos entornos) | pasa |
| G3 | `[G3]`: `prod` sin etiqueta, o con una que no es `vX.Y.Z`, se bloquea; en `dev` no hace falta | pasa |
| G4 | `[G4]` (los dos entornos): bloqueo que muestra la versión encontrada | pasa |
| G5 | `[G5]`: checks en el orden exacto, y después `sam deploy`; `dev` sin `npm run test:integration` | pasa |
| G6 | `[G6]`: cada check que falla bloquea, nombra el check y no ejecuta los siguientes | pasa |
| G7 | `[G7]`: argumentos exactos de `sam deploy` (`commit=<SHA> version=<etiqueta>` en `prod`; `commit=<SHA> entorno=dev` en `dev`); no fija perfil (`AWS_PROFILE` llega intacto, sin `--profile`) | pasa |
| G8 | `[G8]`: el comando termina con el código de `sam deploy` (0, 2, 7) | pasa |
| H0 | `[H0]`: `npm run deploy:web -- dev` → `DEPLOY BLOQUEADO: el entorno dev no tiene web`, sin `aws` (v3.2, decisión 22) | pasa |
| H1 | `[H1]`: rama, cambios sin commit, etiqueta y Node, sin llamar a `aws` | pasa |
| H2 | `[H2]`: `describe-stacks --stack-name comparador-prod --region us-east-1` | pasa |
| H3 | `[H3]`: compila con `VITE_API_URL` = `HttpApiUrl` y escribe `web/dist/version.json` con `commit` y `version` | pasa |
| H4 | `[H4]`: pregunta `¿Subir la web <etiqueta> a <bucket>? (s/N)`; con `n`, Enter, fin de entrada, `si` o `S` termina con código 0 sin subir | pasa |
| H5 | `[H5]`: con `s`, los cuatro comandos en el orden exacto | pasa |
| H6 | `[H6]`: si falla cada uno de los cuatro, código 1 y no se ejecutan los siguientes | pasa |

## Por revisión (no hay prueba automática)

| Caso | Revisión sugerida |
|---|---|
| D9 | Ejecutar `sam validate --lint --template-file infra/template.yaml` donde esté SAM CLI (el LEAD ya lo hizo en la entrega 1 con Node 22) |
| G7 (efecto real) | Que `confirm_changeset = true` haga que `sam` pida confirmación: solo se ve con `sam` real |

## NO VERIFICADO

- **Plantilla en AWS:** D y todo lo que dependa de un despliegue (contrato, "Avisos de contexto").
- **Node 22.23.4:** las pruebas corren con Node 24. G4 se simula; que el script realmente pase con Node 22
  lo verificó el LEAD en la entrega 1; en esta entrega queda sin verificar contra Node 22 real.
- **`describe-stacks` real:** el `aws` falso responde el JSON estándar y entiende `--query` solo en dos formas
  (`Outputs` y `OutputKey=='X'`); un `--query` distinto devolvería el JSON completo.
- **S mayúscula (H4):** la prueba exige que `S` **no** suba nada, por el texto "cualquier respuesta distinta
  de `s`". Si el LEAD quiere aceptar `S`, habría que cambiar el contrato.

## Observaciones

- **Lectura accidental de la plantilla:** una prueba de D (`[D13]`) falló al principio y Jest imprimió la
  plantilla completa en la salida del fallo. La vi sin buscarla; no cambió ninguna prueba (escribí las de D
  contra el contrato). Las fallas eran mías: `aws:SourceArn` aparece como `AWS:SourceArn` (IAM no distingue
  mayúsculas) y los `Description` de la plantilla citaban `comparador_test` y `/comparador/{entorno}/…`;
  ahora se ignoran los `Description`.
- **Decisión 22 pendiente:** H0 depende de `deploy:web -- dev` (v3.2). Si el humano la rechaza, H0 cambia.
- **Entrega 3 y sección I (v3.2)** no están en este encargo: no se escribieron pruebas.

## Preguntas al LEAD (el contrato no lo dice; no se decidió)

1. **D2 y `DB_SSL`.** El contrato D2 dice "las funciones reciben `DB_SSL=true`" y la v3.2 habla de TLS con
   verificación (`DB_SSL_CA_PATH`, sección I, entrega 3). La prueba de D2 verifica solo `DB_SSL=true`; ¿el valor
   cambia en la entrega 3?
2. **G5 y los comandos intermedios.** La prueba exige que, entre los checks y `sam deploy`, no haya más
   comandos de `npm`, `sam` ni `aws` ("ejecuta en este orden"). Si el DEV necesita otro, la pregunta es si el
   contrato lo admite.
