# ADR 0005: Agrupación híbrida de productos: claves duras, variantes y similitud de trigramas (pg_trgm)

## Estado

Aceptado. Enmendado el 2026-12-08 y el 2026-12-09 (ver "Historial de cambios").

## Contexto

El PRD define que "un mismo producto vendido en distintos comercios se reconoce por similitud de
nombre", previa normalización de mayúsculas, tildes, signos y unidades ("1,5 L", "1.5L" y
"1500 ml" son equivalentes); que "dos productos con distinta marca o distinto tamaño/presentación
no se consideran el mismo producto"; y que "el nivel de similitud mínimo para agrupar es
configurable". HU-02 agrega: un producto que no supera el umbral con ningún grupo crea un grupo
nuevo, y si un comercio tiene dos publicaciones del mismo grupo se usa la de menor precio. El
reconocimiento por código de barras (EAN) y la IA están fuera de alcance.

La versión original de este ADR comparaba con `similarity()` "el resto del nombre" (el nombre sin
marca ni tamaño). Al preparar el contrato de HU-02 se vio que eso **contradice el criterio de
aceptación 2**: en "Coca Cola 1.5L" el resto queda vacío y en "Gaseosa Coca-Cola 1,5 L" queda
"gaseosa", así que su similitud es 0 y no se agruparían. Además, la similitud de trigramas por sí
sola no distingue variantes ("Coca Cola" y "Coca Cola Zero", "Entera" y "Descremada"), y agrupar
productos distintos es peor para el usuario que dejar un mismo producto en dos grupos.

## Decisión

Estrategia **híbrida**: reglas duras determinan quién puede agruparse con quién, y la similitud
de trigramas solo desempata entre candidatos que ya son compatibles. **Prioridad: evitar falsos
positivos** (agrupar productos distintos). Ante la duda, no se agrupa.

La agrupación se calcula **al guardar** cada producto scrapeado:

1. **Normalizar** el nombre: minúsculas, sin tildes ni signos, separador decimal unificado y
   unidades convertidas a unidad base (ml, g, u).
2. **Extraer las claves duras**: marca y tamaño/presentación en unidad base, y la cantidad de
   unidades por paquete (`multiplo`, 1 si no es multipaquete). Si la web no entrega la marca, se
   infiere con un diccionario de marcas configurable. Una marca ausente solo coincide con otra
   marca ausente, y lo mismo vale para el tamaño.
3. **Extraer las variantes** con un diccionario configurable de variantes (sabor, tipo, contenido
   de azúcar, presentación comercial). Cada dimensión tiene valores con sinónimos; el resultado es
   la **clave de variantes** del producto (vacía si no tiene ninguna).
4. **Calcular el resto del nombre**: el nombre normalizado sin la marca, sin el tamaño, sin el
   multipaquete, sin las variantes y sin los **términos genéricos** del diccionario configurable
   (por ejemplo "gaseosa" o "bebida").
5. **Buscar candidatos** solo entre los grupos con la misma marca, el mismo tamaño, el mismo
   `multiplo` **y la misma clave de variantes**. Una variante presente en un producto y ausente en
   otro, o con otro valor, hace que no sean candidatos, sin importar la similitud.
6. **Decidir con el resto del nombre**, sobre los candidatos:

   | Resto del producto | Resto del candidato | Decisión |
   |---|---|---|
   | Con contenido | Con contenido | Primero, los dos restos deben tener **el mismo conjunto de palabras** (sin las `palabrasVacias`) y **la misma lista ordenada de números**; si no, no se agrupa (enmienda 2026-12-09). Si coinciden, se calcula `similarity()` (`pg_trgm`) entre los dos restos y, si el mejor candidato **supera** `UMBRAL_SIMILITUD`, se agrupa; si no, grupo nuevo |
   | Vacío | Vacío | Se agrupa **solo si la marca no es nula**: ya coinciden marca, tamaño, `multiplo` y variantes, y ninguno tiene información que los distinga |
   | Vacío | Con contenido (o al revés) | **No se agrupa**: uno de los dos trae una característica que el otro no tiene |

   Con varios candidatos válidos, gana el de mayor similitud; con empate, el de menor `id`. Un
   resto vacío nunca provoca por sí solo una agrupación ni un rechazo: cuenta solo junto con las
   demás claves, como indica la tabla.
7. Si no hay ningún candidato que cumpla, se crea un grupo nuevo.

**Ajustes de la enmienda del 2026-12-09** (contrato de HU-02 v5, decisiones 28–33):

- **Palabras y números (paso 6):** el umbral no separa productos que difieren en una sola palabra o
  en un número. Por ejemplo, "6 porciones" contra "10 porciones" da 0.83. La regla de palabras y
  números lo decide antes de `similarity()`.
- **Multipaquete escrito con una palabra** (`twopack`, `tripack`, `fourpack`, `sixpack`, y
  `paquete N` junto a un tamaño por unidad): el número va a `multiplo` (paso 2).
- **Envase (`presentacion`):** un envase que aparece en un solo producto no los hace distintos ni
  cuenta en el resto. Dos envases distintos (lata contra botella) sí los hacen distintos (paso 5).
- **Reagrupar lo existente:** `npm run db:reagrupar` rehace los grupos ya guardados con la regla
  vigente. Trabaja un comercio a la vez, en transacciones cortas y sin bloquear tablas. Nunca se
  ejecuta solo, y en AWS requiere confirmación humana. Los `id` de algunos grupos pueden cambiar.

**Configuración (no código, ADR 0010):** `UMBRAL_SIMILITUD` (valor inicial 0.6), el diccionario de
marcas, el diccionario de términos genéricos, el diccionario de variantes y la lista de
`palabrasVacias` (desde el 2026-12-09). Los diccionarios
son listas editables sin cambiar código y vienen vacíos si no se configuran; el contrato de HU-02
fija su formato y sus valores iniciales.

### Resultados esperados (con los valores iniciales del contrato de HU-02)

| Producto A | Producto B | Resultado | Regla que decide |
|---|---|---|---|
| Coca Cola 1.5L | Gaseosa Coca-Cola 1,5 L | Agrupar | 6 (ambos restos vacíos: "gaseosa" es término genérico) |
| Coca Cola Zero 1.5L | Gaseosa Coca-Cola Zero 1,5 L | Agrupar | 6 (ambos restos vacíos, variante igual) |
| Coca Cola 1.5L | Coca Cola Zero 1.5L | No agrupar | 5 (variantes distintas) |
| Coca Cola 1.5L | Coca Cola 2L | No agrupar | 5 (tamaño distinto) |
| Leche Gloria Entera 1L | Leche Gloria Descremada 1L | No agrupar | 5 (variantes incompatibles) |
| Torta Tres Leches 6 Porciones | Torta Tres Leches 10 Porciones | No agrupar | 6 (números distintos; enmienda 2026-12-09) |
| Tripack Leche Gloria 390g | Sixpack Leche Gloria 390g | No agrupar | 5 (`multiplo` 3 contra 6; enmienda 2026-12-09) |

## Alternativas consideradas

- **Comparar el resto del nombre sin más reglas (versión original de este ADR)** — simple, pero
  contradice el criterio de aceptación 2 y no impide agrupar variantes. Se descartó.
- **Comparar el nombre normalizado completo con `similarity()`** — resuelve el criterio 2 (≈ 0.69,
  cálculo a mano), pero con el umbral de 0.6 puede agrupar "Coca Cola" con "Coca Cola Zero" porque
  la marca y el tamaño dominan la similitud. Se descartó por riesgo de falsos positivos.
- **Similitud calculada en Node** (librería tipo token-set ratio) — más control del algoritmo y
  fácil de testear aislado. No se eligió porque obliga a traer los candidatos a la memoria de la
  Lambda y no aprovecha los índices de la base de datos.
- **Embeddings semánticos + pgvector** — más robusto ante sinónimos. No se eligió porque requiere
  una API de pago o un modelo propio, es menos explicable al usuario y se acerca a la IA que el
  PRD deja fuera de alcance.

## Consecuencias

- Las reglas duras del PRD (marca y tamaño distintos nunca se agrupan) se cumplen por
  construcción, no dependen del umbral. Lo mismo ocurre con las variantes del diccionario.
- La similitud se resuelve en la base con índices GIN de trigramas sobre el resto del nombre;
  `pg_trgm` está disponible sin costo en RDS.
- El mismo índice de trigramas puede servir para la búsqueda tolerante (ver ADR de búsqueda), pero
  la búsqueda necesita el texto completo, no solo el resto: ver el ADR 0006 y el contrato de HU-03.
- **Trade-off (recall):** al priorizar evitar falsos positivos, un mismo producto puede quedar en
  dos grupos. Por ejemplo, "Coca Cola 1.5L" y "Coca Cola Retornable 1.5L" no se agrupan si
  "retornable" no está en el diccionario de variantes, porque uno trae una palabra que el otro no.
- **Trade-off (recall, enmienda 2026-12-09):** con la regla de palabras y números, un mismo producto
  escrito distinto ("atún en aceite" y "atún en aceite vegetal") puede quedar en dos grupos. Se
  corrige con configuración (`terminosGenericos` o `palabrasVacias`), sin cambiar código.
- **Trade-off (mantenimiento):** la calidad depende de mantener los diccionarios (marcas, términos
  genéricos, variantes y palabras vacías) y de extraer bien marca y tamaño; un diccionario incompleto genera grupos
  duplicados, no grupos mezclados. Requiere mantenimiento manual.
- **Trade-off (testabilidad):** parte de la lógica vive en SQL, por lo que necesita tests de
  integración contra PostgreSQL real (previstos en `CLAUDE.md`), no solo tests unitarios.
- La creación de la extensión, de la tabla, de la clave foránea y de los índices debe hacerse en
  migraciones no bloqueantes (`CREATE INDEX CONCURRENTLY`), según `CLAUDE.md`.

## Historial de cambios

| Fecha | Cambio | Motivo | Aprobado por |
|---|---|---|---|
| (original) | Normalizar → claves duras → candidatos → `similarity()` del resto del nombre contra `UMBRAL_SIMILITUD` | Decisión inicial | — |
| 2026-12-08 | Estrategia híbrida: términos genéricos, variantes incompatibles que impiden agrupar, reglas para restos vacíos y prioridad a evitar falsos positivos. Se agregan `multiplo` y la clave de variantes a las claves duras | Contradicción con el criterio de aceptación 2 de HU-02 (resto vacío vs. "gaseosa" = similitud 0) y falta de regla para variantes | Humano (2026-12-08) |
| 2026-12-09 | Regla de palabras y números antes de `similarity()`; multipaquete escrito con una palabra; envase presente en un solo producto no distingue; `palabrasVacias` configurable; comando `db:reagrupar` | Con datos reales se mezclaban productos distintos (grupos 612, 1079 y 67) y el umbral no los separaba | Humano (2026-12-09, decisiones 28–33 del contrato de HU-02) |

Artefactos alineados con esta enmienda: `TECH-DESIGN.md` (modelo de datos, valores iniciales,
criterios de HU-02, riesgos), `hus/HU-02-reconocer-mismo-producto.md` (criterio 8) y
`contratos/CONTRATO-HU-02.md` v3. Enmienda del 2026-12-09: `contratos/CONTRATO-HU-02.md` v5.
