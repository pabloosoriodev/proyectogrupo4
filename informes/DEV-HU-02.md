# Informe DEV — HU-02 Reconocer el mismo producto por nombre similar

**Contrato:** `contratos/CONTRATO-HU-02.md` **v4** (Aprobado; la v3 se construyó primero y la v4 no exigió cambios de código) · **Rama:** `feature/hu-02-agrupacion` · **Fecha:** 2026-12-08
**Estado:** código y migración entregados; **la migración no se ejecutó y nada se verificó contra PostgreSQL** (ver "NO VERIFICADO").

## Qué se creó

| Ruta | Qué hace |
|---|---|
| `scraper/src/agrupacion/normalizar.js` | Lógica pura: normalización (N), unidades, multipaquete (`N x tamaño`, `xN`, `pack N`), marca de la web o inferida (M), variantes y términos genéricos (D), `resto_normalizado`. Los diccionarios llegan por parámetro; no hay ninguno en el código |
| `scraper/src/agrupacion/agrupar.js` | Agrupación al guardar: candidatos por claves duras + variantes (`IS NOT DISTINCT FROM`), reglas de resto vacío/con contenido, `similarity()` de `pg_trgm` estrictamente mayor que el umbral, mayor similitud y menor `id` en empate. Crea el `producto_grupo` si no hay candidato |
| `scraper/src/repositorio.js` | `guardarPublicaciones(comercioId, productos, { umbral, diccionarios })`: guarda `nombre_normalizado` y agrupa **en la misma transacción** (R1). Devuelve `{ gruposCreados, publicacionesAgrupadas }` |
| `scraper/src/procesarMensaje.js` | Pasa umbral y diccionarios; log `info` `"Agrupación terminada"` con `gruposCreados` y `publicacionesAgrupadas` (el campo `comercio` lo trae el logger hijo) (R7). Un fallo sigue el camino de HU-01 (DLQ) |
| `scraper/src/config/comercios.js` | Claves opcionales `marcas`, `terminosGenericos`, `variantes`; inválidas = `ConfigError` que nombra la clave (M6, D3). El resultado trae `diccionarios` |
| `scraper/src/orquestar.js` | El mensaje por comercio lleva `diccionarios` (así el scraper de AWS no relee la configuración) |
| `scraper/src/local.js`, `scraper/src/handlers/scraper.js` | Local: lee `UMBRAL_SIMILITUD` antes de pedir ninguna web (U4). AWS: el scraper lee el parámetro en cada invocación |
| `shared/src/config.js` | `parseUmbralSimilitud` (número entre 0 y 1; vacío = falta), `getAgrupacionLocalConfig`, `getAgrupacionAwsConfig` |
| `db/migrations/1796700000000_producto-grupo.js` | `pg_trgm`, `producto_grupo`, `publicacion.nombre_normalizado`, clave foránea `NOT VALID` + `VALIDATE`, índice de claves y GIN de trigramas, ambos `CONCURRENTLY`. Idempotente; `down` deja `grupo_id` nulo y no borra `comercio` ni `publicacion` |
| `infra/template.yaml` | `UMBRAL_SIMILITUD_PARAMETER_NAME` = `/comparador/${Entorno}/UMBRAL_SIMILITUD` y `SSMParameterReadPolicy` para `ScraperFunction`. Sin el valor |
| `.env.example` | `UMBRAL_SIMILITUD=0.6` y formato de `marcas`, `terminosGenericos` y `variantes` |

Variables de entorno nuevas: `UMBRAL_SIMILITUD` (local) y `UMBRAL_SIMILITUD_PARAMETER_NAME` (AWS, la fija la plantilla).
Sin dependencias nuevas.

## Cómo se probaría a mano

1. Aplicar la migración (ver abajo) y poner `UMBRAL_SIMILITUD=0.6` en `.env`.
2. Añadir `marcas`, `terminosGenericos` y `variantes` al JSON de `COMERCIOS_CONFIG_PATH` (valores iniciales de la sección D del contrato) y apuntar a webs falsas VTEX (no a webs reales).
3. `npm run scrape:local` y consultar `publicacion.grupo_id` y `producto_grupo`.

## Revisión por la v4 (R7, G6, decisiones 26 y 27)

- **R7 / decisión 26:** ya se cumplía. `publicacionesAgrupadas` = publicaciones del comercio cuyo `grupo_id` pasó de nulo a no nulo en la ejecución (las que crearon un grupo y las que se unieron); no cuenta las que ya tenían grupo. `gruposCreados` = grupos nuevos creados para ese comercio en la ejecución. Ambos salen de `agrupar.js` y se registran en `procesarMensaje.js`.
- **G6 / decisión 27:** sin cambios. `nombre_display` = `nombre_original` de la publicación que crea el grupo, por lo que coincide con alguna publicación del grupo sin importar el orden de los comercios.

## Decisiones de implementación que el contrato no fijaba (revisar)

- **Serialización de la agrupación entre comercios.** Los comercios se guardan en paralelo en `scrape:local`; sin coordinar, dos comercios no ven los grupos que el otro aún no confirmó y G1 dependería del azar. Cada transacción toma un bloqueo de aplicación (`pg_try_advisory_xact_lock`, con reintento cada 50 ms desde Node para no chocar con el `query_timeout` del pool) justo antes de agrupar. El scraping web sigue en paralelo.
- **`pack` suelto.** Solo cuenta como multipaquete `pack N`, `N x tamaño` y `xN`. Un "pack" sin cantidad queda en el resto del nombre.
- **Varias variantes de la misma dimensión** (p. ej. "zero light"): la clave lleva ambas (`azucar=light|azucar=zero`).
- **Número suelto sin unidad** (p. ej. "Detergente 3"): no es tamaño. Un número con unidad tipo `u` ("6 unidades") sí es tamaño `6 u`. Separador `.` o `,` siempre decimal ("1.500 ml" = 1,5 ml).
- **`nombre_normalizado`** se reescribe al actualizar una publicación; su `grupo_id` no cambia (decisión 7).
- **`down` no elimina `pg_trgm`** (puede haberla creado otro usuario y HU-03 la usará).
- **U2 y U3.** El umbral inicial `0.6` figura en la plantilla solo como texto de descripción y comentario, no como valor de ningún recurso. El parámetro `/comparador/{entorno}/UMBRAL_SIMILITUD` no lo crea la plantilla (igual que `.../comercios`); hay que crearlo aparte.
- Un `lint` se ejecutó con los archivos sin commit del TESTER presentes en el árbol; no los toqué.

## Comandos ejecutados (Node v24.21.0)

> El encargo pide Node 22.23.4; la terminal arrancó con **v24.21.0** y `nvm list` solo mostró 18.20.8. No pude cambiar de versión. Los resultados son con v24.21.0.

| Comando | Resultado |
|---|---|
| `npm run lint` (ESLint + Prettier) | OK |
| `npm run build:scraper` | OK (`infra/dist/scraper`) |
| Script ad hoc (fuera del repo) sobre `normalizar.js` con 19 nombres de los casos N, M, V, E, G10–G12 | Marca, tamaño, `multiplo`, variantes y resto como pide el contrato (p. ej. "Coca Cola Pack 6 x 330 ml" → 330 ml, `multiplo` 6; "Coca Cola Sin Azúcar 1.5L" → `azucar=zero`; "Gloria Leche Entera 1 L" → resto `leche`) |
| Script ad hoc sobre `parseComerciosConfig` y `parseUmbralSimilitud` | `marcas`/`terminosGenericos`/`variantes` inválidos → error que nombra la clave; umbral `0.6`, `0`, `1` válidos; vacío, `1.1`, `abc`, `-0.1` inválidos. (La primera corrida falló por una barra invertida mal escrita en la expresión regular; corregida y repetida.) |

## NO VERIFICADO

- **La migración no se ejecutó.** El humano confirmó `npm run db:migrate` en la ventana del DEV, pero el entorno no tiene `.env` ni variables `DB_*`; no inventé credenciales. `CREATE EXTENSION pg_trgm` puede requerir un usuario con más permisos que `comparador_app`.
- **Todo lo que toca PostgreSQL:** las consultas SQL de `agrupar.js` (candidatos, `similarity()`, inserción, `UPDATE` con `unnest`), el bloqueo, R1–R6, I3 (clave foránea) e I4 (índices), I8 (`down`) y los casos G, V, E y U1 de punta a punta con `npm run scrape:local`.
- Los umbrales de E5 y U1 (similitud real de `pg_trgm`).
- `U3`/plantilla: revisada a mano; no se validó con `sam validate` ni se desplegó.
- Calidad con datos reales y webs reales: no se usaron.
- Node 22.23.4: no verificado.
