# VEREDICTO — Calidad de la agrupación con datos reales (entorno `dev`)

**Fecha:** 2026-12-10 · **Rama:** `chore/calidad-agrupacion` · **Cierra:** HU-03 #2 y HU-04 #2 (calidad con datos reales)
**Entrega:** DEV `5d567e9` (`informes/DEV-DEV-DICCIONARIO-PRESENTACION.md`) · TESTER: no intervino · **Veredicto: 🟢 VERDE**

## Qué se midió y cómo

Universo: los **683 grupos** que devuelven las 5 búsquedas configuradas (leche, arroz, azúcar, atún, aceite)
en la API de dev, con sus 876 publicaciones. Todo en solo lectura (`GET /v1/productos` y
`GET /v1/productos/{id}/precios`), de forma secuencial. Las mediciones las hizo el LEAD.

- **Precisión** (¿se juntó lo que no debía?): el LEAD juzgó los grupos con varios comercios comparando los
  nombres de cada comercio. Donde el enlace de la web contradecía el nombre (los enlaces de Plaza Vea a veces
  están desactualizados), abrió la página en un navegador real y leyó el título.
- **Recall** (¿se separó lo que era igual?): por cada grupo con una sola publicación de Plaza Vea se buscó un
  grupo de Wong/Metro con la misma marca, el mismo tamaño y un nombre idéntico o casi idéntico (similitud de
  palabras, sin contar los envases). Es una estimación por nombre, no un cálculo exacto.

## Resultado

### Antes del diccionario (`/comparador/dev/comercios` versión 1, sin diccionarios)

| Medida | Resultado |
|---|---|
| Grupos / publicaciones | 683 / 876 |
| Grupos con varios comercios | 180 (167 con 2 y 13 con 3) |
| **Precisión** | **0 mezclas erróneas en 53 grupos juzgados**: 35 de Wong–Metro (muestra con semilla fija) y los 18 con Plaza Vea |
| Recall Wong–Metro | ~100 % (162 agrupados, 0 duplicados sueltos): comparten catálogo |
| **Recall Plaza Vea** | **~33–47 %**: solo 18 de sus 270 publicaciones se juntaban con otro comercio; 20 grupos tenían un equivalente exacto salvo la palabra de envase («Bolsa», «Botella», «Lata», «Caja») |

**Causa:** la regla v5 exige las mismas palabras en los dos nombres y el JSON no tenía diccionarios, así que
«Arroz Extra COSTEÑO **Bolsa** 5Kg» (Plaza Vea) y «Arroz Extra Costeño 5kg» (Wong/Metro) quedaban separados.

### Cambio

Con autorización del humano, el DEV añadió a `/comparador/dev/comercios` (versión 2) la dimensión
`variantes.presentacion` con los envases `bolsa`, `botella`, `lata`, `caja`, `pote`, `doypack`, `sachet`,
`frasco` y `tarro`, hizo un snapshot (`comparador-dev-pre-reagrupar-20261210-1107`) y ejecutó
`db:reagrupar`: **22 publicaciones reagrupadas, 22 grupos eliminados, 0 creados**.

La dimensión `presentacion` (decisión 30, caso V9 del contrato) hace que un envase presente en un solo
producto no lo distinga, pero que dos envases distintos (botella contra bolsa) sí lo hagan.

**Predicción previa del LEAD** con el analizador real del repo (`crearAnalizador` y `variantesCompatibles`):
19 de los 20 pares exactos se agruparían, 0 sin el diccionario. **Resultado real: 19 de 20.** El que quedó
fuera es «Leche Piamonte **Botella** 946 ml» frente a «**Bolsa** 946 ml», que **debe** quedar separado: son dos
envases distintos.

### Después (medición del LEAD sobre el mismo universo)

| Medida | Antes | Después |
|---|---|---|
| Grupos | 683 | **661** (−22, igual que los eliminados por `db:reagrupar`) |
| Publicaciones | 876 | 876 (ninguna se perdió) |
| Grupos con varios comercios | 180 | **191** |
| Grupos con los 3 comercios | 13 | **24** |
| Grupos con Plaza Vea y otro comercio | 18 | **39** |
| **Precisión de los 22 grupos nuevos** | — | **22 de 22 correctos** (0 mezclas) |
| Candidatos exactos de Plaza Vea que siguen sueltos | 20 | **1** (el de Piamonte, correcto) |
| **Recall Plaza Vea** | ~33–47 % | **~72–98 %** |
| Recall Wong–Metro | ~100 % | ~100 % |

**Precisión total medida: 0 mezclas erróneas en 75 grupos con varios comercios** (53 antes del cambio y 22
nuevos). En total se juzgaron con el título de la página cinco casos dudosos (leche en polvo Gloria 96 g, leche
Gloria 946 ml, Danlac 900 ml, aceite Cocinero 900 ml y aceite de coco Olivos del Sur 200 ml): en todos el
título confirmó que era el mismo producto.

## Definition of Done

| Punto | Resultado | Evidencia |
|---|---|---|
| Diccionario cargado | 🟢 | Parameter Store `/comparador/dev/comercios` versión 2, releído por el LEAD: clave `variantes.presentacion` con los 9 envases; el resto del JSON no cambió |
| Snapshot previo | 🟢 | `comparador-dev-pre-reagrupar-20261210-1107`, `available`, manual (comprobado por el LEAD) |
| `db:reagrupar` | 🟡 reportado | El DEV imprimió el resumen; el LEAD lo contrastó con la API (−22 grupos, 876 publicaciones) |
| Permisos tras reagrupar | 🟡 reportado | `db:check -- --permisos` correcto según el DEV; contraseña de migraciones no guardada |
| Colas | 🟢 | `ScrapingQueue` y `ScrapingDlq` en 0 (comprobado por el LEAD) |
| Sin secretos | 🟢 | Informe y parámetros sin credenciales |
| Alcance | 🟢 | Sin cambios de código ni de infraestructura; sin invocar el scraper ni el orquestador |
| Rutas | 🟢 | `[DEV]` solo `informes/DEV-*`; `[LEAD]` solo `informes/VEREDICTO-*`, `DEPLOY-PLAN.md` y `dashboard/` |

## Rollback (no hizo falta)

Volver a subir el JSON versión 1 (está en el informe del DEV) y volver a ejecutar `db:reagrupar`. El snapshot
queda como red de seguridad.

## Límites de esta medición

- El universo son las 5 búsquedas configuradas; no representa todo el catálogo de los comercios.
- El recall es una estimación: candidatos por marca, tamaño y similitud de nombre. Los 15 candidatos
  restantes con similitud ≥ 0,8 incluyen casos que difieren en una palabra (por ejemplo «Blanco», «en Polvo»,
  «Light») y que pueden o no ser el mismo producto. Se pueden recuperar añadiendo `palabrasVacias` o
  `terminosGenericos`, pero no se hizo para no arriesgar falsas mezclas.
- La precisión la juzgó una persona (el LEAD) con los nombres de las webs, no un oráculo externo.
- No se midió la similitud `pg_trgm` por separado; la validación es el resultado real de `db:reagrupar`.
- Los próximos scrapings (06:00 Lima) agrupan ya con el diccionario versión 2.

## Pendiente que no bloquea

- **Marcas:** sin diccionario `marcas`, algún producto sin marca en la web usa el comercio como marca (por
  ejemplo «Wong»). No afecta a la agrupación medida.
- **`azucar` sin tilde** devuelve solo 3 resultados (observado por el DEV, no investigado).
