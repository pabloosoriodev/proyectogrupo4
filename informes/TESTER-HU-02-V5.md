# Informe TESTER — HU-02 v5 (no mezclar productos distintos en un mismo grupo)

**Rol:** TESTER · **Fecha:** 2026-12-09 · **Rama:** `feature/hu-02-v5` (commits `a8f1bf5`, `4d4a814` y el de este informe)
**Spec:** `contratos/CONTRATO-HU-02.md` **v5** (Aprobado el 2026-12-09) y sus aclaraciones v5.1 (34–37)
**Encargo:** `encargos/ENCARGO-TESTER-HU-02-V5.md`

## Entorno

- `node -v` → **`v22.23.4`**; npm 10; Jest 30.5.2.
- Base: `comparador_test` (PostgreSQL 16 local). `comparador_dev` no se tocó: `db:reagrupar` corre
  siempre a través de un proxy del TESTER que corta cualquier conexión a otra base.
- Sin AWS.

## Resultados

Corrida sobre `4d4a814`, con los cambios del DEV **aún sin commit** en
`scraper/src/agrupacion/` y `scraper/src/config/comercios.js`. El DEV todavía no había entregado la v5
ni el script `db:reagrupar`, así que **los rojos de abajo son lo esperado antes de su entrega**. El
veredicto tiene que repetir la corrida sobre el commit de la ENTREGA DEV.

| Comando (Node 22.23.4) | Resultado |
|---|---|
| `npm run test:integration` completo (modo `psql` nativo, ver la última sección) | **437 de 466**; 27 de 30 suites en verde |
| — fallas de `hu02/reagrupar.test.js` | 13 de 15: RG1–RG9 (`db:reagrupar` no existe) |
| — fallas de `hu02/palabrasYNumeros.test.js` | 15 de 18: S1–S4, S7–S11, S13, V9 y D5 (la regla v5 aún no está) |
| — fallas de `hu02/configuracion.test.js` | 1: U1 (ver "NO VERIFICADO", punto 4) |
| Todas las demás suites (Sprint 0, HU-01, HU-02 v4, HU-03, HU-04, DEPLOY-01, **DEPLOY-02 28/28**) | En verde |
| `hu02/arnesReagrupar.test.js` (autoprueba del arnés de RG) | 4 de 4 |
| `npm run test` | 1 falla: RG10, porque falta el script `db:reagrupar` en `package.json`; el resto en verde |
| `npm run lint` | Código 0 |

Pasan ya, con el código actual: S5, S6, S12, G9, G9c y todas las pruebas de la v4.

## Caso del contrato → prueba

| Caso | Prueba | Archivo |
|---|---|---|
| S1 Números distintos | Tortas de 6 y 10 porciones → grupos distintos (la similitud de los restos guardados es > 0.6) | `tests/integration/hu02/palabrasYNumeros.test.js` |
| S2 Una palabra de más | Lata de atún con corvina y sola → grupos distintos (similitud > 0.6) | ídem |
| S3 Palabras distintas | Torta de café y de sauco → grupos distintos | ídem |
| S4 Variante fuera del diccionario | Sin la clave `variantes`, Laive light y sin light → grupos distintos (similitud > 0.6) | ídem |
| S5 Mismo producto, otro orden | Laive con las palabras en otro orden → mismo grupo | ídem |
| S6 Palabra vacía | "Filete de Atún Primor 140g" y "Filete Atún Primor 140g" → mismo grupo | ídem |
| S7 Sin `palabrasVacias` | S6 sin la clave → grupos distintos | ídem |
| S8 Medida que no es tamaño | Lechero de 14cm y 10cm → grupos distintos | ídem |
| S9 Multipaquete en una palabra | Sixpack contra lata suelta → grupos distintos; el sixpack con `multiplo` 6 | ídem |
| S10 Mismo multipaquete escrito distinto | Sixpack y "Pack 6" → mismo grupo, `multiplo` 6 y 6 | ídem |
| S11 No depende del umbral | S2 con `UMBRAL_SIMILITUD` = 0 → grupos distintos | ídem |
| S12 El umbral sigue mandando | S6 con `UMBRAL_SIMILITUD` = 0.9 → grupos distintos (y la similitud de los restos es < 0.9) | ídem |
| S13 Multipaquetes de distinta cantidad | Tripack y sixpack → grupos distintos, `multiplo` 3 y 6 | ídem |
| V9 Envase en uno solo | Arroz Paisana con y sin "Bolsa" → mismo grupo; la clave de variantes es la del producto que lo creó (`presentacion=bolsa` o `''`, según `nombre_display`) | ídem |
| D5 `palabrasVacias` inválida | Texto, objeto, lista con un número o con un texto vacío → código ≠ 0, log `error` que nombra `palabrasVacias` y ninguna petición a las webs | ídem |
| U1 ajustado | Par de S6: con el umbral 0.05 por debajo de la similitud se agrupan y 0.05 por encima no; se comprueba que la similitud de los restos guardados queda entre los dos umbrales | `tests/integration/hu02/configuracion.test.js` |
| G9 y G9c ajustados | Pares con las mismas palabras en otro orden (sin marca; sin tamaño) → mismo grupo | `tests/integration/hu02/agrupacion.test.js` |
| RG1 Rehace los grupos | Base "de la v4" sembrada por el TESTER → código 0, ninguna publicación sin grupo, tortas y latas en 4 grupos distintos | `tests/integration/hu02/reagrupar.test.js` |
| RG2 Mismo resultado que desde cero | El reparto (conjuntos de publicaciones, sin mirar `id`) es igual al de la regla v5 según S1, S2, S5 y S6, e igual al que dejó `scrape:local` sobre la base limpia | ídem |
| RG3 Sin grupos vacíos | Ningún `producto_grupo` sin publicaciones (en toda la base) | ídem |
| RG4 Solo cambia el grupo | Todas las columnas de todas las publicaciones, salvo `grupo_id`, iguales antes y después | ídem |
| RG5 Repetible | Dos ejecuciones: la segunda no cambia ningún `grupo_id` ni crea grupos | ídem |
| RG6 Sin bloqueos | Ver "RG6" más abajo | ídem |
| RG7 Falla a la mitad | El proxy corta la conexión justo después de la primera escritura que deja la sesión dentro de una transacción → código ≠ 0, log `error`, ninguna publicación con `grupo_id` nulo; al repetir sin corte, el reparto de RG2 y sin grupos vacíos | ídem |
| RG8 Configuración inválida | Falta `UMBRAL_SIMILITUD`, vacía, fuera de [0, 1], y `terminosGenericos`, `variantes`, `palabrasVacias` o `marcas` inválidos → código ≠ 0, log `error` que la nombra, y `publicacion` y `producto_grupo` idénticas antes y después | ídem |
| RG9 Log final | Un log `info` `"Reagrupación terminada"` con los tres campos numéricos, y además iguales a lo observado en la base: `publicacionesReagrupadas` = publicaciones cuyo `grupo_id` cambió; `gruposCreados` = ids nuevos; `gruposEliminados` = ids que desaparecieron | ídem |
| RG10 Nunca automático | El script existe; ningún otro script de `package.json` (build, deploy) lo invoca; la plantilla SAM y los archivos de `infra/` (sin artefactos generados) no lo nombran | `tests/unit/hu02/reagruparFueraDelDespliegue.test.js` |

### RG6: cómo se observa

`db:reagrupar` corre a través de un proxy de PostgreSQL del TESTER (`tests/helpers/proxyPostgres.js`)
que ve cada sentencia. La prueba exige:

1. Ninguna sentencia `LOCK TABLE`, `TRUNCATE`, `ALTER`, `CREATE` ni `DROP`.
2. Al menos dos transacciones (`BEGIN`), una por cada comercio de la suite ("por comercio").
3. Antes de cada `COMMIT`, el proxy detiene la sentencia y la prueba mira `pg_locks` de esa sesión
   (identificada por su `client_port` en `pg_stat_activity`). Sobre `publicacion` y `producto_grupo`
   solo puede tener `AccessShareLock`, `RowShareLock` o `RowExclusiveLock`, es decir, de fila.
4. En ese mismo momento, otra conexión lee las dos tablas con `lock_timeout` de 2 s y debe
   responder. Es la lectura que hace la API.

## Pruebas de la v4 que contradecían la v5 (ajustadas, no en silencio)

| Caso | Par de la v4 | Por qué contradice la v5 | Par nuevo |
|---|---|---|---|
| G9 | "Galleta Soda Clasica 200 g" / "Galletas Soda Clasica 200 g" | "galleta" ≠ "galletas": la regla 28 los separa, y la redacción v5 de G9 pide las mismas palabras | "Galleta Soda Clasica 200 g" / "Galleta Clasica Soda 200 g" |
| G9c | "Mayonesa Clasica" / "Mayonesas Clasica" | Igual que G9 | "Mayonesa Clasica" / "Clasica Mayonesa" |
| U1 | "Arroz Costeño Extra Grande 1 kg" / "… Extra Fino 1 kg" | "grande" ≠ "fino": con la v5 no se agrupan con ningún umbral | El par de S6, como sugiere el contrato |

Además, `CONFIG_INICIAL` (`tests/fixtures/hu02/contratoHu02.js`) suma `palabrasVacias` con su valor
inicial. La sección S dice que los casos usan la sección D "con sus valores iniciales (incluida
`palabrasVacias`)", así que todas las pruebas de HU-02 corren con esa clave.

## Cómo se ejecutan

Con Node 22.23.4 y sin otra corrida de integración en paralelo:

```text
npm run test               # RG10
npm run test:integration   # S, V9, D5, U1, G9, G9c y RG1–RG9
```

## NO VERIFICADO / NO EJECUTADO

1. **RG1–RG10, S, V9 y D5 contra el código v5:** el DEV todavía no lo entregó. Las pruebas están
   escritas y fallan por eso. El arnés de RG (proxy, bloqueos y corte) está comprobado con su
   autoprueba, pero las pruebas RG no se pudieron ver en verde contra un `db:reagrupar` real.
2. **RG6, "la API sigue respondiendo":** se observa con una lectura de las dos tablas desde otra
   conexión, en pausa antes de cada `COMMIT` (es lo que hace la API). No se levanta la API durante
   la reagrupación.
3. **RG10, "lo ejecuta una persona con confirmación":** es una regla de operación; solo se prueba
   que no está en el build, en el despliegue ni en ninguna Lambda.
4. **U1:** pasó en la corrida del commit `9f7f93f` y falló en la última, contra los cambios del DEV
   a medias (el par de S6 no quedó junto con el umbral 0.05 por debajo de la similitud). Hay que
   repetirlo sobre la entrega del DEV.
5. **Calidad con datos reales:** las pruebas usan los nombres reales del contrato servidos por webs
   falsas. La reagrupación de `comparador_dev` real queda fuera, como dice el contrato.

## Preguntas para el LEAD

Ninguna abierta. Las aclaraciones v5.1 (34–37) no cambian ninguna prueba:

- **34 (orden de "desde cero"):** los datos de RG2 no dependen del orden. Cada producto tiene a lo
  sumo un compañero compatible (los Primor de S6 y los Laive de S5); las tortas y las latas quedan
  solas. Cualquier orden da el mismo reparto.
- **35 (twopack… sin tamaño):** S9, S10 y S13 traen tamaño; no les afecta.
- **36 (D4 y "presentacion"):** D4 no está en este encargo.
- **37 (reusar grupos):** RG4 solo compara columnas de `publicacion`. RG9 cuenta como
  `gruposCreados` los id nuevos y como `gruposEliminados` los que desaparecen: un grupo reusado no
  cuenta en ninguno de los dos.

## Archivos (solo rutas TESTER)

- `tests/fixtures/hu02/contratoHu02.js`: `palabrasVacias`, `db:reagrupar` y su log.
- `tests/helpers/proxyPostgres.js`: proxy de PostgreSQL (guarda de `comparador_test`, sentencias,
  pausa antes de `COMMIT`, corte en una transacción).
- `tests/helpers/reagruparHu02.js`: ejecución de `db:reagrupar`, siembra v4 y lecturas.
- `tests/integration/hu02/palabrasYNumeros.test.js` (S, V9 y D5) y `tests/integration/hu02/reagrupar.test.js` (RG1–RG9).
- `tests/integration/hu02/agrupacion.test.js` (G9, G9c) y `tests/integration/hu02/configuracion.test.js` (U1).
- `tests/unit/hu02/reagruparFueraDelDespliegue.test.js` (RG10).

## Arnés de DEPLOY-02 con psql nativo

Encargo `encargos/ENCARGO-TESTER-DEPLOY-02-PSQL-NATIVO.md`; commit propio `4d4a814`. Solo cambia
`tests/helpers/baseDeploy02.js`. Los casos y las aserciones de DEPLOY-02 no cambian.

**Cómo se elige el arnés**

| Variable | Para qué |
|---|---|
| `DEPLOY02_PSQL` | Ruta de un `psql` (aquí `C:/Program Files/PostgreSQL/16/bin/psql.exe`). Si está definida, se usa el modo nativo; si no, el contenedor Docker de siempre (`DEPLOY02_CONTENEDOR`, por defecto `comparador-pg-test`) |
| `DEPLOY02_PGPASSWORD` o `PGPASSWORD` | Contraseña de `postgres`, **solo del entorno** (nunca de `.env` ni de archivos). Sin ella, las pruebas quedan `NO EJECUTADA` con un mensaje que lo dice |
| `DB_HOST` y `DB_PORT` | Dónde conecta el `psql` nativo, por TCP (de `.env` o del entorno) |

- Los roles del arnés (`deploy02_maestro` y `deploy02_sin_permisos`) reciben una contraseña
  aleatoria por corrida, solo en modo nativo, como ya pasaba con `CLAVE_MIGRACIONES`.
- Ninguna contraseña va a la línea de comandos: `psql` la recibe por `PGPASSWORD` en el entorno del
  proceso hijo, con `-w` para que nunca pregunte. El script va por la entrada estándar, con
  `PGCLIENTENCODING=UTF8`.
- La limpieza es la misma de siempre. Después de la corrida se comprobó que no queda ningún rol
  `deploy02_*` ni `comparador_migraciones`, ni ninguna base `comparador_deploy02_*`.

**Cómo se corre en esta máquina** (la contraseña la definió el humano como variable de usuario de
Windows, fuera del chat):

```powershell
$env:DEPLOY02_PSQL = 'C:/Program Files/PostgreSQL/16/bin/psql.exe'
$env:DEPLOY02_PGPASSWORD = [Environment]::GetEnvironmentVariable('DEPLOY02_PGPASSWORD', 'User')
npm run test:integration
```

**Resultado (Node 22.23.4):** `tests/integration/deploy02/` **28 de 28** en modo nativo
(`permisosAws`, `scriptAws` y `verificarPermisos`), sola y dentro de la corrida completa.

**NO VERIFICADO:** el modo Docker después del cambio. Esta máquina no tiene Docker. El camino de
Docker conserva el mismo código que antes (la misma llamada a `docker exec`, sin contraseñas nuevas),
pero no se pudo ejecutar aquí.
