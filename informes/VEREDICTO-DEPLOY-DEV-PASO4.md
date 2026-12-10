# VEREDICTO — Orden de `dev`, paso 4 (parámetros de configuración)

**Fecha:** 2026-12-10 · **Rama:** `chore/dev-deploy-paso4` · **Documento:** `DEPLOY-PLAN.md` ("Orden de acciones en `dev`")
**Entrega:** DEV `b2c8714` · TESTER: no hubo · **Veredicto: 🟢 VERDE**

## Definition of Done

| Punto | Resultado | Evidencia |
|---|---|---|
| Parámetros cargados | 🟢 | `ssm describe-parameters` y `get-parameter` (corrida del LEAD): `UMBRAL_SIMILITUD=0.6`, `UMBRAL_BUSQUEDA=0.3`, `RESULTADOS_POR_PAGINA=20`, `HORAS_PRECIO_VIGENTE=24`, `comercios`; todos `String`, versión 1 |
| Valores iguales a los contratos | 🟢 | `CONTRATO-HU-02` U2, `CONTRATO-HU-03` H1/H2, `.env.example`; JSON de comercios igual al ejemplo de `CONTRATO-HU-01` (líneas 100-104) |
| JSON aprobado por el humano | 🟢 | OK del humano antes de cargarlo (2026-12-10) |
| JSON leído de AWS | 🟢 | `wong`, `plaza-vea`, `metro`; `tipo json`; límite 2; 5 búsquedas; tope 100 |
| Sin valores fijos en el código | 🟢 | Los valores viven en Parameter Store; el diff no toca código |
| Sin secretos | 🟢 | Ningún parámetro es secreto; el informe no contiene credenciales |
| Alcance respetado | 🟢 | Sin smoke tests ni orquestador |
| Resiliencia (retries/DLQ) | No aplica | Sin integración nueva |

## Propiedad de rutas

| Commit | Archivos | Resultado |
|---|---|---|
| `b2c8714` `[DEV]` | `informes/DEV-DEPLOY-DEV-PASO4.md` | 🟢 ruta del DEV |

## NO VERIFICADO

- Que `parseComerciosConfig` acepte el JSON y que las webs respondan y `robots.txt` no prohíba `/api/`:
  lo reporta el DEV; el LEAD solo comparó el contenido con el contrato.
- Que las Lambdas lean estos parámetros: se comprueba en el paso 5 (smoke tests) y el paso 6 (orquestador).

## Para tener en cuenta

- `marcas`, `terminosGenericos`, `variantes` y `palabrasVacias` quedan vacíos: el scraping funciona,
  pero la agrupación de HU-02 puede ser menos precisa hasta definirlos. Se añaden después sin tocar
  código.
