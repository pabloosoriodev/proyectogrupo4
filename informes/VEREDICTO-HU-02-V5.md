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

## Para cerrar

1. El LEAD integra `main` en la rama (PR #21 a #23, que solo cambian documentación) y abre el PR.
2. El humano acepta los NO VERIFICADO y mergea.
3. Con la confirmación del humano, el LEAD ejecuta `db:reagrupar` sobre `comparador_dev` y revisa los
   grupos 612, 1079 y 67, además de la comparación de HU-04.
4. KAN-2 pasa a Finalizada.
