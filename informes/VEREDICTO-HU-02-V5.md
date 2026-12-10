# Veredicto — HU-02 v5 No mezclar productos distintos en un mismo grupo

**Fecha:** 2026-12-10 · **LEAD** · **Rama:** `feature/hu-02-v5`. La base es `main` `e2ee6d1` más el
merge `9f7f93f`; HEAD `b5757e3`.
**Spec:** `contratos/CONTRATO-HU-02.md` **v5.1**: decisiones 28–33 y aclaraciones 34–37, aprobadas
por el humano el 2026-12-09.
**Entregas:**
- DEV `b5757e3`: `informes/DEV-HU-02-V5.md`.
- TESTER `a8f1bf5` (pruebas), `4d4a814` (arnés de DEPLOY-02 con `psql` nativo) y `7f5e7a9`
  (informe): `informes/TESTER-HU-02-V5.md`.
- Jira: KAN-2, reabierta para la v5.

## Resultado

**🟢 Cumple (vuelta 1).** Toda la integración pasa en esta máquina, **466/466**. Incluye las 28 de
DEPLOY-02, que antes solo corrían con Docker.

## Cómo se verificó

Se trabajó en un clon limpio de `feature/hu-02-v5` en `b5757e3`, con Node 22.23.4 y npm 10. Se pausó
al DEV y al TESTER, y se hizo **una sola corrida** de integración, sin otras en paralelo contra
`comparador_test`.

| Comando | Resultado |
|---|---|
| `npm ci` | Código 0 |
| `npm run lint` | Código 0 |
| `npm run test` | Código 0: 15 suites, 145 pasan y 1 se omite (la misma de antes) |
| `npm run test:integration` (con `.env`, `DEPLOY02_PSQL` y `DEPLOY02_PGPASSWORD` en el entorno, nunca en archivos) | **Código 0: 30 suites y 466/466**. No hay ninguna prueba `NO EJECUTADA` |
| `npm run build` | Código 0 |
| `sam validate --lint --template-file infra/template.yaml` | Código 0, "is a valid SAM Template" |
| `npm audit --omit=dev --audit-level=high` | Código 0, 0 vulnerabilidades |
| Cluster después de DEPLOY-02 | 0 roles `deploy02%` y 0 bases `comparador_deploy02%`: quedó limpio |

## Definición de «Hecho» (contrato v5.1)

| Punto | Resultado | Evidencia |
|---|---|---|
| Sección S, casos S1 a S13 (palabras y números) | 🟢 | `tests/integration/hu02/palabrasYNumeros.test.js`, en la integración 466/466 |
| V9: el envase aparece en un solo producto (decisión 30) | 🟢 | Ídem |
| D5: `palabrasVacias` inválida | 🟢 | `tests/integration/hu02/configuracion.test.js` |
| U1 ajustado, G9 y G9c con la redacción v5 | 🟢 | `configuracion.test.js` y `agrupacion.test.js`. U1 había fallado contra los cambios a medias del DEV y pasa sobre la entrega |
| Pruebas de la v4, HU-01, HU-03, HU-04, Sprint 0 y DEPLOY-01 sin regresión | 🟢 | Están dentro de los 466/466 |
| RG1 a RG9 (`db:reagrupar`: rehace los grupos, mismo reparto que desde cero, sin grupos vacíos, solo cambia `grupo_id`, repetible, falla a la mitad, configuración inválida y log final) | 🟢 | `tests/integration/hu02/reagrupar.test.js`. Usa un proxy que corta cualquier conexión que no sea a `comparador_test` (`tests/helpers/proxyPostgres.js`) |
| RG6: sin bloqueos de tabla | 🟢 | La prueba lee las dos tablas desde otra conexión mientras se reagrupa. Revisión: no aparece `LOCK TABLE`, `TRUNCATE`, `ALTER TABLE` ni `DROP TABLE` en `db/reagrupar.js` ni en `scraper/src/agrupacion/reagrupar.js` |
| RG10: nunca automático | 🟢 | `tests/unit/hu02/reagruparFueraDelDespliegue.test.js`. `infra/` no menciona `reagrupar`. Solo existe el script `db:reagrupar` en `package.json`, que se ejecuta a mano |
| D4: ningún término, variante ni marca escrito en el código | 🟢 | Los valores salen del JSON de comercios. En el código quedan solo nombres que fija el contrato: la dimensión `presentacion` (aclaración 34) y las palabras de multipaquete `twopack`, `tripack`, `fourpack` y `sixpack` (`scraper/src/agrupacion/normalizar.js:32-35`). Estas últimas los fija la decisión 29, igual que `pack N` (decisión 17) y las unidades de la sección N |
| Sin migración y sin cambios de esquema | 🟢 | El commit del DEV no toca `db/migrations/` |
| Sin credenciales en el código | 🟢 | `.env.example` solo agrega nombres de variables. La contraseña de postgres del arnés se lee solo del entorno (`tests/helpers/baseDeploy02.js`) |
| Arnés de DEPLOY-02 también con `psql` nativo (encargo del 2026-12-09) | 🟢 | 28/28 en modo nativo, dentro de la integración. Los casos no cambiaron: el commit `4d4a814` solo toca `tests/helpers/baseDeploy02.js` |

## Propiedad de rutas

`git log 9f7f93f..b5757e3 --name-only`:

| Commit | Rol | Archivos | ¿Dentro de sus rutas? |
|---|---|---|---|
| `b5757e3` | `[DEV]` | `.env.example`, `db/reagrupar.js`, `informes/DEV-HU-02-V5.md`, `package.json`, `scraper/src/agrupacion/{agrupar,normalizar,reagrupar}.js`, `scraper/src/config/comercios.js`, `shared/src/config.js` | Sí |
| `a8f1bf5`, `4d4a814`, `7f5e7a9` | `[TESTER]` | `tests/**` e `informes/TESTER-HU-02-V5.md` | Sí |
| `9758ae0`, `3bdefd7`, `a761c2f`, `20f0248` | `[LEAD]` | `encargos/**`, `adrs/**`, `contratos/**` | Sí |

No hay ningún hallazgo. Todos los commits llevan su prefijo.

## Devoluciones

Ninguna. Las dudas del DEV sobre el contrato se resolvieron **antes** de programar, con las
aclaraciones 34 a 37 (v5.1, aprobadas por el humano). El TESTER confirmó que no cambiaban ninguna
prueba.

## NO VERIFICADO (para decisión humana)

1. **La calidad con datos reales:** falta ejecutar `npm run db:reagrupar` sobre `comparador_dev` y
   revisar los grupos 612, 1079 y 67. El contrato lo deja fuera de las pruebas. Lo ejecuta el LEAD
   **con confirmación del humano**. El DEV avisa que no sabe cuánto tarda con el volumen real.
2. **La ejecución a la vez que el scraper:** se serializa con el mismo bloqueo de aplicación, pero
   no se probó con los dos corriendo juntos. Recomendación: correrlo cuando no haya scraping.
3. **El modo Docker del arnés de DEPLOY-02:** esta máquina no tiene Docker. Ese camino conserva la
   misma llamada a `docker exec` que antes. Hay que confirmarlo en la otra máquina.
4. **AWS:** la Lambda no está desplegada. Las reglas nuevas viajan en el mensaje de SQS con los
   diccionarios, igual que `marcas`, `terminosGenericos` y `variantes`.
5. **RG6, "la API sigue respondiendo":** se observa con lecturas desde otra conexión. No se levantó
   la API durante la reagrupación.

## Verificación posterior con datos reales (2026-12-10, autorizada por el humano)

El humano pidió verificar los NO VERIFICADO 1, 3, 4 y 5. El 2 lo aceptó sin verificar.

Antes de empezar, el LEAD respaldó en el scratchpad (fuera del repo) el `grupo_id` de las 2647
publicaciones y la tabla `producto_grupo` de `comparador_dev`.

- **Configuración usada:** los 3 comercios, los 5 términos de búsqueda, los diccionarios de la
  sección D con sus valores iniciales y `UMBRAL_SIMILITUD` = 0.6. Se armó en el scratchpad, fuera
  del repo, porque en el repo no hay ningún JSON con datos reales.

| # | Qué se hizo | Resultado |
|---|---|---|
| 1 | `npm run db:reagrupar` sobre `comparador_dev` | Código 0 en ~2 s. `publicacionesReagrupadas` 493, `gruposCreados` 354, `gruposEliminados` 1. Quedaron 1801 grupos, 0 publicaciones sin grupo y 0 grupos vacíos. **Segunda corrida (RG5):** 0, 0 y 0 |
| 1 | Grupos 612, 1079 y 67 | **612**: solo "Torta Tres Leches 10 Porciones" (Metro y Wong). Las tortas de 6 y 16 porciones y las de cada sabor quedaron en grupos propios. **1079**: solo el filete de atún sin agregado (Metro y Wong). Corvina, camarón, papaya, etc., quedaron en grupos propios. **67**: las dos formas de escribir "Leche Light sin Lactosa UHT Laive" (Plaza Vea, Metro y Wong, caso S5). "Leche sin Lactosa" (sin light) quedó aparte |
| 1 | Comparación de HU-04 (`GET /v1/productos/{id}/precios`) | **612**: Metro S/ 37.40 y Wong S/ 49.90, las dos de 10 porciones. Antes mostraba S/ 24.90, que era la torta de 6 porciones. **67**: Plaza Vea S/ 5.20, Metro S/ 5.60 y Wong S/ 5.60. **1079**: Metro y Wong a S/ 8.90 |
| 1 | Grupos con varios comercios | 66 grupos con 3 comercios y 691 con 2. Antes eran 87 y 566. Bajan los de 3 porque ya no se juntan productos distintos |
| 3 | Arnés de DEPLOY-02 sin Docker | 28/28 con `psql` nativo, dentro de la integración 466/466 (arriba). El modo Docker sigue sin ejecutarse en esta máquina |
| 4 | Scraper en local (`npm run scrape:local`, el mismo código de la Lambda) contra las webs reales | Código 0 en 12 s. Metro: 6 publicaciones agrupadas y 4 grupos nuevos. Wong: 48 y 9. **Plaza Vea falló:** su web respondió HTTP 500 a la búsqueda "azúcar" en los 3 intentos; el comercio se marcó fallido y quedó 1 entrada en la DLQ local, como dice HU-01. Después, `db:reagrupar` dio 0, 0 y 0: **el scraper agrupa igual que la regla v5 desde cero.** Total: 2701 publicaciones en 1814 grupos, 0 sin grupo |
| 5 | La API levantada (`npm run dev:api`, usuario de solo lectura) mientras corrían las dos reagrupaciones | 1749 peticiones a búsqueda y comparación, **todas 200**. 0 errores; la más lenta tardó 129 ms |

Ver la API mientras se reagrupa tiene un límite: la reagrupación duró ~2 s, así que solo una parte
de las 1749 peticiones cayó dentro de esa ventana.

**El NO VERIFICADO 4 sigue así para AWS real:** no hay nada desplegado.

## Para cerrar

1. El LEAD integra `main` en la rama (PR #21 a #23, que solo cambian documentación) y abre el PR.
2. El humano acepta los NO VERIFICADO y mergea.
3. Con la confirmación del humano, el LEAD ejecuta `db:reagrupar` sobre `comparador_dev` y revisa los
   grupos 612, 1079 y 67, además de la comparación de HU-04.
4. KAN-2 pasa a Finalizada.

## Cierre (2026-12-10)

- **Mergeado a `main`** con el PR #24 (`16d4d12`). La sección "Verificación posterior con datos
  reales" llegó a `main` en este PR aparte, porque se subió después del merge.
- **Decisión del humano sobre los NO VERIFICADO:**
  - **Verificados:** el 1, el 3 y el 5, más el 4 en local (ver la sección anterior).
  - **Aceptado sin verificar:** el 2.
  - **Siguen abiertos:** el modo Docker del arnés de DEPLOY-02 y AWS real, que se verán en la otra
    máquina y en el primer `deploy:dev`.
- `comparador_dev` ya está reagrupado con la regla v5.
- KAN-2 pasa a Finalizada.

## Verificación posterior (2026-12-10, entorno `dev` en AWS)

Evidencia: `informes/VEREDICTO-DEPLOY-DEV-PASO6.md`.

| NO VERIFICADO | Estado | Evidencia |
|---|---|---|
| 4. AWS real | 🟢 verificado en dev | El scraper desplegado agrupó en AWS: 293 grupos (Plaza Vea), 268 (Metro) y 128 (Wong), sin errores |
| 2. Reagrupación a la vez que el scraper | 🔴 probado el 2026-12-10: **hallazgo abierto** | El TESTER lo probó (`tests/integration/hu02/reagruparConcurrente.test.js`, 7 casos; reproducido por el LEAD: 6 pasan y **1 falla**). `reagrupar()` lee todas las publicaciones **sin bloqueo** (`reagrupar.js:308`) y solo toma el bloqueo al aplicar (`:229-230`): si el scraper confirma entre la lectura y la aplicación, quedan **grupos duplicados** (el mismo producto en dos grupos, sin comparar precios). Sin cuelgues ni deadlock. Corrige lo que decía este veredicto («se serializa con el mismo bloqueo»): serializa la aplicación, no la lectura. Decisión del humano pendiente (A: mantener la mitigación operativa y documentarla; B: corregir con cambio de contrato y de código). Detalle en `informes/VEREDICTO-VERIFICACION-HU01-HU02.md` |
| 3. Modo Docker del arnés de DEPLOY-02 | 🟢 verificado | TESTER: `DEPLOY02_PSQL=` vacío (camino `docker exec`), 3 suites, **28/28**, clúster idéntico antes y después, sin roles ni bases `deploy02_*` residuales (`informes/TESTER-VERIFICACION-POSTERIOR.md`, tarea 3) |

**Calidad con datos reales en AWS (actualizado el 2026-12-10):** medida en `informes/VEREDICTO-CALIDAD-AGRUPACION.md`. Antes del
diccionario `variantes.presentacion`, Plaza Vea casi no se agrupaba con Wong/Metro (~33–47 % de recall) porque
la regla de mismas palabras exigía la palabra de envase en ambos nombres; la precisión ya era del 100 %. Tras
cargarlo (`/comparador/dev/comercios` versión 2) y reagrupar, 22 publicaciones se juntaron con su equivalente,
sin ninguna mezcla errónea, y el recall de Plaza Vea subió a ~72–98 %. Sin diccionario `marcas`, algún producto
sin marca en la web sigue usando el comercio como marca (por ejemplo «Wong»).
