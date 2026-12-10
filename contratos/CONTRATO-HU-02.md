# CONTRATO — HU-02 Reconocer el mismo producto por nombre similar

**Tipo:** Feature
**Versión:** v5.1
**Estado:** Aprobado (v5: 2026-12-09, humano; decisiones 28 a 33). Aclaraciones v5.1 (34 a 37) pendientes del humano
**Origen:** [`hus/HU-02-reconocer-mismo-producto.md`](../hus/HU-02-reconocer-mismo-producto.md)
(PRD v1.2, CAMBIO-01) · Jira [KAN-2](https://grupo4aifirst.atlassian.net/browse/KAN-2)

> Las líneas marcadas `DECISIÓN PROPUESTA` no vienen de la HU, del PRD, del TDD ni de un ADR. El
> humano las aprobó todas el 2026-12-08 (decisiones 1 a 10, 17, 18 y 21 a 25).
> Las líneas marcadas `Decisión 11–16, 19 y 20` vienen de las respuestas del humano.
>
> **Por qué existe la v5.** Con datos reales, la v4 junta productos distintos en un mismo grupo, y
> HU-04 los compara como si fueran el mismo. La evidencia está en la sección S. Una sola palabra
> distinta deja la similitud entre 0.76 y 0.87, por encima del umbral de 0.6. Subir el umbral no lo
> arregla, porque los pares correctos que solo cambian el envase ("bolsa", "botella") caen en el mismo
> rango. La v5 agrega una regla que no depende del umbral: **para agrupar, los dos restos deben tener
> las mismas palabras y los mismos números**.

---

## Paquete de contexto

| Fuente | Por qué entra |
|---|---|
| HU-02, criterios 1–8 | Historia y criterios de aceptación (la HU no trae escenarios Gherkin). El criterio 8 (variantes) se agregó el 2026-12-08 |
| PRD v1.2, "Identificación del mismo producto" | Normalización, marca y tamaño distintos nunca se agrupan, umbral configurable |
| PRD v1.2, Supuesto 3 y RN-7 | Un precio por comercio: el menor, con oferta si existe |
| PRD v1.2, "Requisitos no funcionales" | Umbral de similitud por configuración, nunca en el código; resiliencia |
| PRD v1.2, "Alcance — No incluye" | Sin código de barras (EAN), sin IA |
| TECH-DESIGN, "Modelo de datos" (`producto_grupo`, `publicacion`) | Columnas e índices de los grupos; valores derivados (`precioComparacion`) |
| TECH-DESIGN, "Valores de configuración iniciales" | `UMBRAL_SIMILITUD` = 0.6 y diccionarios editables |
| TECH-DESIGN, "Agrupación de productos (HU-02)" | Criterios técnicos de esta HU |
| ADR-0005 (enmendado 2026-12-08) | Estrategia híbrida: claves duras (marca, tamaño, `multiplo`) + variantes incompatibles + términos genéricos + reglas de resto vacío + `similarity()` de `pg_trgm` contra `UMBRAL_SIMILITUD`; prioridad: evitar falsos positivos; se calcula **al guardar** |
| ADR-0010 | `UMBRAL_SIMILITUD` vive en la configuración (Parameter Store), no en el código |
| `CONTRATO-HU-01.md` v6 (decisiones 9, 11, 28 y "Nombres que no se negocian") | Tabla `publicacion` con `grupo_id` nulo, escritura todo o nada por comercio, variable vacía = falta, comando `npm run scrape:local`, campos de log |
| Base que dejó HU-01 (`db/migrations/1794977884792_comercio-publicacion.js`, `scraper/src/repositorio.js`) | Estado real: `comercio` y `publicacion` existen; `publicacion.grupo_id` es `bigint NULL` **sin clave foránea**; **no existen** `producto_grupo`, `categoria` ni `publicacion.nombre_normalizado`; la extensión `pg_trgm` no está |
| `CLAUDE.md` | Rutas de cada rol; migraciones no bloqueantes y con confirmación; sin valores fijos; retries y DLQ |

No entran: ADR-0004 (los adaptadores no cambian), ADR-0006 y ADR-0007 (búsqueda y API son HU-03 y
HU-04), ADR-0008 (HU-02 no tiene pantalla), ADR-0003 y ADR-0011 (se heredan sin cambios del
contrato HU-01).

## Interfaz observable

HU-02 no tiene pantalla ni endpoint. Se observa desde afuera por las mismas vías que HU-01:

1. **El comando local `npm run scrape:local`** (contrato HU-01, caso A): la agrupación ocurre
   **al guardar** las publicaciones (ADR-0005), dentro de esa misma ejecución. `DECISIÓN PROPUESTA`
   #1: no hay un comando nuevo.
2. **Las tablas `publicacion` y `producto_grupo`** de PostgreSQL (`publicacion.grupo_id` deja de
   ser nulo).
3. **Los logs JSON** por la salida estándar.
4. **La plantilla `infra/template.yaml`** y la **migración** de `db/migrations/`, verificadas por
   revisión (sin despliegue, decisión 13 de HU-01).

En las pruebas, igual que en HU-01, las webs son servidores falsos VTEX; cada producto de prueba
es un `productName` y un `brand` (formato del contrato HU-01, "Formato de las webs").

## Comportamiento

### N. Normalización (criterio 1)

El resultado se observa en `producto_grupo` (`marca_normalizada`, `tamano_valor`, `tamano_unidad`)
y en `publicacion.nombre_normalizado`, después de `npm run scrape:local`.

**Reglas fijas por el PRD y el TDD**

- Se ignoran mayúsculas, tildes y signos.
- Las unidades se llevan a una unidad base: `ml`, `g` o `u` (valores de `tamano_unidad`).
- El separador decimal puede ser coma o punto.

**Equivalencias de unidades** (`DECISIÓN PROPUESTA` #2; el PRD solo da el ejemplo de litros y
mililitros):

| Se escribe | Unidad base | Factor |
|---|---|---|
| `l`, `lt`, `lts`, `litro`, `litros` | `ml` | × 1000 |
| `ml`, `cc` | `ml` | × 1 |
| `kg`, `kgs`, `kilo`, `kilos` | `g` | × 1000 |
| `g`, `gr`, `grs`, `gramo`, `gramos` | `g` | × 1 |
| `u`, `un`, `und`, `unid`, `unidad`, `unidades` | `u` | × 1 |

| Caso | Entrada (producto de una web falsa) | Salida esperada | Origen |
|---|---|---|---|
| N1 Litros, punto | `productName` "Coca Cola 1.5L" | El grupo tiene `tamano_valor` = 1500 y `tamano_unidad` = `ml` | Crit. 1; TDD HU-02 viñeta 1 |
| N2 Litros, coma y espacio | "Gaseosa Coca-Cola 1,5 L" | `tamano_valor` = 1500, `tamano_unidad` = `ml` | Crit. 1; TDD HU-02 viñeta 1 |
| N3 Mililitros | "Coca Cola 1500 ml" | `tamano_valor` = 1500, `tamano_unidad` = `ml` | Crit. 1; TDD HU-02 viñeta 1 |
| N4 Kilos | "Arroz Costeño 1 kg" | `tamano_valor` = 1000, `tamano_unidad` = `g` | Crit. 1; `DECISIÓN PROPUESTA` #2 |
| N5 Mayúsculas, tildes y signos | `brand` "COSTEÑO" en un comercio y "Costeño" en otro | Misma `marca_normalizada` en las dos publicaciones (sin tildes: `costeno`) | Crit. 1 |
| N6 Signos en la marca | `brand` "Coca-Cola" y `brand` "Coca Cola" | Misma `marca_normalizada` (`coca cola`) | Crit. 1; PRD |
| N7 `nombre_normalizado` guardado | Cualquier producto guardado | `publicacion.nombre_normalizado` no es nulo y es solo minúsculas, dígitos y espacios simples, sin espacios al inicio ni al final | TDD modelo de datos; `DECISIÓN PROPUESTA` #3 (formato exacto) |

### G. Agrupación (criterios 2, 3, 4 y 7)

**Entrada:** `npm run scrape:local` con productos de los comercios activos (caso A de HU-01).
Después de guardar las publicaciones de un comercio, todas las de ese comercio con `grupo_id`
nulo quedan con un `grupo_id` no nulo que apunta a una fila de `producto_grupo`.

**Algoritmo (ADR-0005 enmendado; decisión 20).** Para cada publicación nueva o sin grupo:

1. **Normalizar** el nombre (sección N).
2. **Claves duras:** `marca_normalizada` (la de la web, o la inferida con `marcas`; sección M),
   tamaño (`tamano_valor`, `tamano_unidad`) y `multiplo`. Una marca ausente solo coincide con otra
   marca ausente; un tamaño ausente solo con otro ausente (decisión 12). Un multipaquete es otro
   producto que su unidad suelta y que otro multipaquete de distinta cantidad (decisión 12).
3. **Variantes:** se extraen con el diccionario `variantes` (sección D) y forman la **clave de
   variantes** (`''` si no hay ninguna).
4. **Resto del nombre:** el nombre normalizado sin marca, tamaño, multipaquete, variantes ni
   términos de `terminosGenericos`. Se guarda como `resto_normalizado`.
5. **Candidatos:** solo los grupos con la **misma** marca, tamaño, `multiplo` **y clave de
   variantes**. Las variantes distintas, o presentes en uno y ausentes en el otro, descartan al
   candidato **sin importar la similitud**.
6. **Decisión** según el resto del nombre:

| Resto del producto | Resto del candidato | Decisión |
|---|---|---|
| Con contenido | Con contenido | Primero, las **palabras** y los **números** de los dos restos deben ser iguales (sección S; v5, `DECISIÓN PROPUESTA` #28). Si no lo son, el candidato se descarta **sin importar la similitud**. Si lo son, se calcula `similarity()` entre los dos restos y se agrupa con el mejor candidato que **supere** `UMBRAL_SIMILITUD` (estrictamente mayor) |
| Vacío | Vacío | Se agrupa **solo si `marca_normalizada` no es nula** |
| Vacío | Con contenido (o al revés) | **No se agrupa** |

7. Con varios candidatos válidos gana la mayor similitud; con empate, el menor `id`. Si no hay
   candidato, se crea un grupo nuevo (criterio 7).

Principio: **ante la duda no se agrupa** (prioridad: evitar falsos positivos). Un mismo producto
puede quedar en dos grupos; dos productos distintos no deben quedar en uno.

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| G1 Mismo producto, nombres distintos | Wong: "Coca Cola 1.5L" (`brand` "Coca Cola"). Plaza Vea: "Gaseosa Coca-Cola 1,5 L" (`brand` "Coca-Cola"). `UMBRAL_SIMILITUD` = 0.6 y "gaseosa" en `terminosGenericos` | Las dos publicaciones tienen el **mismo** `grupo_id`; existe **un** solo `producto_grupo` para ellas (los dos restos quedan vacíos y la marca no es nula, caso E1) | Crit. 2; TDD HU-02 viñeta 2; ADR-0005 paso 6 |
| G2 Tamaños distintos | "Coca Cola 1.5L" y "Coca Cola 500 ml" (misma marca) | **Distinto** `grupo_id`: 2 grupos (1500 ml y 500 ml) | Crit. 3; TDD HU-02 viñeta 3 |
| G3 Marcas distintas | "Arroz Costeño 1 kg" (`brand` "Costeño") y "Arroz Paisana 1 kg" (`brand` "Paisana") | **Distinto** `grupo_id`: 2 grupos | Crit. 4; TDD HU-02 viñeta 4 |
| G4 Marca y tamaño distintos pase lo que pase | Dos productos con marca distinta y `UMBRAL_SIMILITUD` = 0 | Siguen en grupos distintos (la marca y el tamaño no dependen del umbral) | ADR-0005 consecuencias |
| G5 Producto nuevo | Un producto sin ningún grupo con su marca y tamaño, o cuyo mejor candidato no supera el umbral | Se crea **un** `producto_grupo` nuevo y la publicación apunta a él | Crit. 7; TDD HU-02 viñeta 6 |
| G6 Grupo recién creado | Cualquier `producto_grupo` creado | Tiene `marca_normalizada`, `tamano_valor`, `tamano_unidad`, `multiplo`, `variantes` y `resto_normalizado` según N1–N6, M y D y `nombre_display` igual al `nombre_original` de la publicación que lo creó. **El orden de procesamiento de los comercios no está fijado** (decisión 27): la prueba verifica que `nombre_display` sea igual al `nombre_original` de **alguna** publicación del grupo | TDD modelo de datos; decisiones 19 y 27 |
| G7 Dos publicaciones del mismo comercio | Wong tiene dos publicaciones (`url` distintas) del mismo producto | Las dos quedan con el mismo `grupo_id`; **las dos filas se conservan** | Crit. 6 (parte de datos); decisión de HU-01 sobre `url` única por comercio |
| G8 Empate | Dos grupos candidatos con la misma similitud máxima | Gana el de menor `id` | `DECISIÓN PROPUESTA` #4 |
| G9 Sin marca | Dos productos de comercios distintos, sin `brand` y sin marca inferible (M2), con el mismo tamaño, restos con las mismas palabras y números (sección S) y similitud > umbral | `marca_normalizada` nula en el grupo; las dos publicaciones tienen el **mismo** `grupo_id` | Decisión 12 |
| G9b Sin marca contra con marca | Un producto sin marca y otro con marca, mismo tamaño y nombres casi iguales | **Distinto** `grupo_id` | Decisión 12 |
| G9c Sin tamaño | Dos productos con la misma marca y sin tamaño reconocible, restos con las mismas palabras y números (sección S) y similitud > umbral | `tamano_valor` y `tamano_unidad` nulos en el grupo; mismo `grupo_id` | Decisión 12 |
| G9d Sin tamaño contra con tamaño | Un producto sin tamaño y otro con tamaño, misma marca | **Distinto** `grupo_id` | Decisión 12 |
| G10 Multipaquete contra unidad | "Coca Cola 330 ml" y "Coca Cola Pack 6 x 330 ml" (misma marca) | **Distinto** `grupo_id`; el segundo grupo tiene `tamano_valor` = 330, `tamano_unidad` = `ml` y `multiplo` = 6 | Decisión 12; reconocimiento del multipaquete: `DECISIÓN PROPUESTA` #17 |
| G11 Multipaquetes de distinta cantidad | "Coca Cola Pack 6 x 330 ml" y "Coca Cola Pack 12 x 330 ml" | **Distinto** `grupo_id` | Decisión 12 |
| G12 Mismo multipaquete | "Coca Cola Pack 6 x 330 ml" (comercio A) y "Gaseosa Coca-Cola x6 330 ml" (comercio B), similitud > umbral | Mismo `grupo_id` | Decisión 12; `DECISIÓN PROPUESTA` #17 |

### V. Variantes (criterio 8; ADR-0005 pasos 3 y 5)

Los valores iniciales del diccionario están en la sección D. Cada caso usa dos comercios distintos.

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| V1 Zero contra sin variante | "Coca Cola 1.5L" y "Coca Cola Zero 1.5L" | **Distinto** `grupo_id`; el segundo grupo tiene `variantes` = `azucar=zero` y el primero `''` | Crit. 8; ADR-0005 paso 5 |
| V2 Misma variante | "Coca Cola Zero 1.5L" y "Gaseosa Coca-Cola Zero 1,5 L" | **Mismo** `grupo_id` (restos vacíos, variante igual) | Crit. 8; ADR-0005 paso 6 |
| V3 Variantes incompatibles | "Leche Gloria Entera 1L" y "Leche Gloria Descremada 1L" (`brand` "Gloria") | **Distinto** `grupo_id`: `variantes` = `tipo=entera` y `tipo=descremada` | Crit. 8; ADR-0005 |
| V4 Sinónimos | "Coca Cola Zero 1.5L" y "Coca Cola Cero 1.5L" | **Mismo** `grupo_id` (zero y cero son el mismo valor) | `DECISIÓN PROPUESTA` #21 |
| V5 Variante en otra posición | "Leche Gloria Entera 1L" y "Gloria Leche Entera 1 L" | **Mismo** `grupo_id` (restos "leche" y "leche": similitud 1) | ADR-0005 paso 6 |
| V6 Independiente del umbral | Las del caso V3 con `UMBRAL_SIMILITUD` = 0 | Siguen en grupos distintos | Crit. 8; ADR-0005 paso 5 |
| V7 Variante en uno solo | "Coca Cola 1.5L" y "Coca Cola Sin Azúcar 1.5L" | **Distinto** `grupo_id` | `DECISIÓN PROPUESTA` #24 |
| V8 Dimensión distinta | "Coca Cola Zero Lata 330 ml" y "Coca Cola Zero Botella 330 ml" | **Distinto** `grupo_id` (`azucar=zero|presentacion=lata` contra `azucar=zero|presentacion=botella`) | `DECISIÓN PROPUESTA` #25 |
| V9 Envase en uno solo (v5) | "Arroz Superior Paisana Bolsa 5kg" y "Arroz Superior Paisana 5kg" (`brand` "Paisana") | **Mismo** `grupo_id` | `DECISIÓN PROPUESTA` #30 |

### E. Resto del nombre vacío o con contenido (ADR-0005 paso 6)

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| E1 Ambos vacíos, con marca | "Coca Cola 1.5L" y "Gaseosa Coca-Cola 1,5 L" (restos vacíos; marca `coca cola`) | **Mismo** `grupo_id` | ADR-0005 paso 6; crit. 2 |
| E2 Ambos vacíos, sin marca | "Gaseosa 1.5L" y "Bebida 1.5L" (sin `brand`, sin marca inferible; restos vacíos) | **Distinto** `grupo_id` (sin marca no se agrupa con resto vacío) | ADR-0005 paso 6; `DECISIÓN PROPUESTA` #23 |
| E3 Uno vacío, otro con contenido | "Coca Cola 1.5L" (resto vacío) y "Coca Cola Retornable 1.5L" ("retornable" no está en ningún diccionario; resto "retornable") | **Distinto** `grupo_id` | ADR-0005 paso 6 |
| E4 Ambos con contenido, similares | "Arroz Costeño Extra 1 kg" y "Arroz Extra Costeño 1 kg" (restos "arroz extra" y "arroz extra": similitud 1) | **Mismo** `grupo_id` | ADR-0005 paso 6 |
| E5 Ambos con contenido, distintos | "Arroz Costeño Extra 1 kg" y "Arroz Costeño Superior 1 kg" (restos "arroz extra" y "arroz superior": similitud ≈ 0.29, calculada a mano; el TESTER la confirma con `pg_trgm`) | **Distinto** `grupo_id` con `UMBRAL_SIMILITUD` = 0.6 | ADR-0005 paso 6 |
| E6 El resto vacío no decide solo | "Coca Cola 1.5L" y "Coca Cola Zero 1.5L" (el resto de los dos queda vacío) | **Distinto** `grupo_id` (decide la variante, no el resto) | ADR-0005 paso 5; crit. 8 |

### S. Mismas palabras y mismos números (v5; `DECISIÓN PROPUESTA` #28)

Se aplica en el paso 6 cuando los dos restos tienen contenido, **antes** de `similarity()`.

- **Palabras del resto:** las palabras de `resto_normalizado`, sin las de `palabrasVacias`
  (sección D). Se comparan como **conjunto**, así que el orden y las repeticiones no importan.
- **Números del resto:** cada secuencia de dígitos que queda en el resto, después de quitar el
  tamaño y el multipaquete. Se comparan como **lista ordenada**: "6" y "10" son distintos, y "2 25"
  es distinto de "225".
- Si las palabras o los números no coinciden, el candidato se descarta, **sea cual sea el umbral**.

Todos los casos usan dos comercios distintos, la misma marca y la sección D con sus valores iniciales
(incluida `palabrasVacias`), salvo que el caso diga otra cosa. Son ejemplos reales de
`comparador_dev` (2026-12-09).

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| S1 Números distintos | "Torta Tres Leches 6 Porciones" y "Torta Tres Leches 10 Porciones" (`brand` "Cuisine & Co", sin tamaño; similitud 0.83) | **Distinto** `grupo_id` | Grupo 612 de `comparador_dev`; #28 |
| S2 Una palabra de más | "Origens Comida para Gatos Filete de Atún con Corvina Lata 85 g" y "Origens Comida para Gatos Filete de Atún Lata 85 g" (similitud 0.83) | **Distinto** `grupo_id` ("corvina" no está en el diccionario de variantes) | Grupo 1079; #28 |
| S3 Palabras distintas | "Torta Tres Leches Café 10 Porciones" y "Torta Tres Leches de Sauco 10 Porciones" | **Distinto** `grupo_id` | Grupo 612; #28 |
| S4 Variante fuera del diccionario | "Leche Light sin Lactosa UHT LAIVE Bolsa 800ml" y "Leche sin Lactosa UHT LAIVE Bolsa 800ml", **sin** la clave `variantes` (similitud 0.87) | **Distinto** `grupo_id` (sobra "light") | Grupo 67; #28 |
| S5 Mismo producto, otro orden | "Leche Light sin Lactosa UHT LAIVE Bolsa 800ml" y "Leche UHT Light Laive Sin Lactosa Bolsa 800ml" | **Mismo** `grupo_id` (mismas palabras; similitud 1) | Grupo 67; #28 |
| S6 Palabra vacía | "Filete de Atún Primor 140g" y "Filete Atún Primor 140g" (`brand` "Primor"; similitud 0.80) | **Mismo** `grupo_id` ("de" está en `palabrasVacias`) | #28 y #31 |
| S7 Sin `palabrasVacias` | Lo mismo que S6, sin la clave `palabrasVacias` | **Distinto** `grupo_id` (sobra "de") | #31 |
| S8 Medida que no es tamaño | "Lechero Krea Cerámica 14cm" y "Lechero Krea Cerámica 10cm" (`brand` "Krea"; "cm" no es unidad de la sección N) | **Distinto** `grupo_id` | `comparador_dev`; #28 |
| S9 Multipaquete en una palabra | "Sixpack Leche Gloria Lata 390g" y "Leche Gloria Lata 390g" (`brand` "Gloria") | **Distinto** `grupo_id`; el grupo del primero tiene `multiplo` = 6 | `comparador_dev`; #29 |
| S10 Mismo multipaquete escrito distinto | "Sixpack Leche Gloria Lata 390g" y "Leche Gloria Lata 390g Pack 6" | **Mismo** `grupo_id` (`multiplo` = 6 en los dos) | #17 y #29 |
| S11 No depende del umbral | Los productos de S2 con `UMBRAL_SIMILITUD` = 0 | Siguen en grupos distintos | #28 |
| S12 El umbral sigue mandando | Los productos de S6 con `UMBRAL_SIMILITUD` = 0.9 (similitud 0.80) | **Distinto** `grupo_id` (criterio 5) | Crit. 5; caso U1 |
| S13 Multipaquetes de distinta cantidad | "Tripack Leche Entera UHT Gloria Caja 946ml" y "Sixpack Leche Entera UHT Gloria Caja 946ml" | **Distinto** `grupo_id` (`multiplo` = 3 y 6). Un multipaquete de distinta cantidad es otro producto, con otro precio | Decisión 12 (caso G11); #29; humano 2026-12-09 |

### RG. Reagrupar lo que ya existe (v5; decisión 32)

La decisión 7 se mantiene para `scrape:local`: una publicación que ya tiene grupo no cambia al
repetir el scraping. Para aplicar la regla v5 a los datos que ya existen hay un **comando aparte**
que se ejecuta a mano.

**Entrada:** `npm run db:reagrupar`, con las mismas variables de base de datos que `db:migrate`, el
mismo JSON de `COMERCIOS_CONFIG_PATH` (diccionarios y `palabrasVacias`) y `UMBRAL_SIMILITUD`.

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| RG1 Rehace los grupos | Una base con publicaciones agrupadas con la regla v4: por ejemplo, la torta de 6 y de 10 porciones (S1) y las latas de atún con corvina y sola (S2) en un mismo grupo | Código 0. Al terminar, **todas** las publicaciones tienen `grupo_id` no nulo, y dos publicaciones comparten grupo solo si cumplen el algoritmo v5 (secciones G, V, E y S). En el ejemplo quedan 4 grupos distintos | Decisión 32 |
| RG2 Mismo resultado que desde cero | La misma base de RG1 | Las publicaciones quedan repartidas **igual** que si se hubieran agrupado desde cero con la regla v5: mismos conjuntos de publicaciones por grupo. Los `id` de los grupos pueden cambiar (el humano lo aceptó) | Decisión 32 |
| RG3 Sin grupos vacíos | Después de RG1 | Ningún `producto_grupo` queda sin publicaciones | Decisión 32 |
| RG4 Solo cambia el grupo | Después de RG1 | Ninguna otra columna de `publicacion` cambia (precios, `fecha_captura`, `url`, `nombre_original`, `nombre_normalizado`, `comercio_id`) | Decisión 32; HU-01 |
| RG5 Repetible | Ejecutar `npm run db:reagrupar` dos veces seguidas | La segunda vez el reparto en grupos no cambia y no se crean grupos nuevos | Decisión 32 |
| RG6 Sin bloqueos | Revisión del comando | No toma bloqueos de tabla completa (`LOCK TABLE`, `TRUNCATE`, cambios de esquema). Trabaja por comercio, en transacciones cortas, y mientras corre la API sigue respondiendo | `CLAUDE.md` §5 y §9 |
| RG7 Falla a la mitad | La conexión se corta mientras se reagrupa un comercio | Código ≠ 0 y un log `error`. Lo que ese comercio estaba cambiando se deshace (ninguna publicación queda con `grupo_id` nulo). Al ejecutar otra vez, termina como en RG1 | Decisión 6 aplicada al comando |
| RG8 Configuración inválida | Falta `UMBRAL_SIMILITUD` o un diccionario es inválido (U4, D3, D5, M6) | Código ≠ 0 y un log `error` que nombra la variable o la clave. **La base no cambia** | Patrón de U4 y D3 |
| RG9 Log final | Ejecución correcta | Un log `info` `"Reagrupación terminada"` con `publicacionesReagrupadas` (cuántas cambiaron de grupo), `gruposCreados` y `gruposEliminados` | Decisión 32 |
| RG10 Nunca automático | `infra/` y la plantilla SAM | El comando no forma parte del build, del despliegue ni de ninguna Lambda. En un entorno de AWS lo ejecuta una persona, con confirmación del humano (`CLAUDE.md` §11) | `CLAUDE.md` §8 y §11 |

### U. Umbral configurable (criterio 5)

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| U1 El umbral decide | Un mismo par de productos con misma marca y tamaño, con las mismas palabras y números (sección S; por ejemplo S6) y similitud intermedia (el TESTER la elige y la calcula con `pg_trgm`). Con `UMBRAL_SIMILITUD` por debajo de esa similitud se agrupan; con `UMBRAL_SIMILITUD` por encima quedan en grupos distintos | El resultado cambia **solo** al cambiar la variable, sin tocar código | Crit. 5; TDD HU-02 viñeta 5 |
| U2 Valor inicial | `.env.example` y la plantilla SAM | `UMBRAL_SIMILITUD` documentada con valor inicial `0.6` | TDD "Valores de configuración iniciales" |
| U3 En AWS | Plantilla SAM | El scraper recibe `UMBRAL_SIMILITUD` desde Parameter Store en `/comparador/{entorno}/UMBRAL_SIMILITUD` (ADR-0010), con permiso de lectura para el scraper; el valor no está escrito en la plantilla ni en el código | ADR-0010; PRD RNF "Configuración"; decisión 16 |
| U4 Falta o es inválido | Falta `UMBRAL_SIMILITUD`, está vacía, no es un número, o está fuera de [0, 1] | `npm run scrape:local` termina con código ≠ 0 y un log `error` que nombra la variable, sin pedir ninguna web. **Una variable vacía cuenta como que falta** | Patrón de la decisión 28 de HU-01; rango `DECISIÓN PROPUESTA` #5 |

### M. Marca que la web no entrega (ADR-0005, paso 2)

El JSON de `COMERCIOS_CONFIG_PATH` (en AWS, `/comparador/{entorno}/comercios`) admite una clave
**opcional** `marcas`: lista de textos (decisión 15). Agrega una clave al formato de HU-01 sin
cambiar las existentes.

```json
{ "comercios": [], "busquedas": [], "maxResultadosPorBusqueda": 100,
  "marcas": ["Coca Cola", "Costeño", "Gloria"] }
```

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| M1 Marca inferida | Producto con `brand` vacío y `productName` "Leche Gloria Entera 1 L"; `marcas` incluye "Gloria" | `marca_normalizada` = `gloria` en su grupo | ADR-0005 paso 2; decisión 15 |
| M2 Marca no encontrada | `brand` vacío y ninguna marca de la lista aparece en el nombre, o `marcas` no está configurada | `marca_normalizada` nula (aplica G9) | ADR-0005; decisión 12 |
| M3 La web gana | `brand` "Costeño" y el nombre contiene otra marca de la lista | Se usa la marca de la web | `DECISIÓN PROPUESTA` #18 |
| M4 Varias coinciden | Dos marcas de la lista aparecen en el nombre | Gana la de texto más largo | `DECISIÓN PROPUESTA` #18 |
| M5 Palabra completa | La marca de la lista es "Ace" y el nombre contiene "aceite" | No coincide: se compara por palabras completas ya normalizadas | `DECISIÓN PROPUESTA` #18 |
| M6 Lista inválida | `marcas` existe pero no es una lista de textos no vacíos | El comando termina con código ≠ 0 y un log `error` que nombra `marcas`, sin pedir ninguna web (como el caso E2 de HU-01) | Caso E2 de HU-01; `DECISIÓN PROPUESTA` #18 |

### D. Diccionarios de términos genéricos y variantes (ADR-0005, pasos 3 y 4)

Van en el mismo JSON de `COMERCIOS_CONFIG_PATH` (en AWS, `/comparador/{entorno}/comercios`), como
claves **opcionales** junto a `marcas`; si faltan, no se quitan términos genéricos ni se
reconocen variantes (`DECISIÓN PROPUESTA` #21). Los valores se comparan ya normalizados (sin
tildes ni mayúsculas) y por palabras completas.

```json
{ "terminosGenericos": ["gaseosa", "gaseosas", "bebida", "bebidas"],
  "variantes": {
    "azucar": [["zero", "cero", "sin azucar"], ["light"]],
    "tipo": [["entera"], ["descremada"], ["semidescremada"], ["deslactosada"], ["evaporada"]],
    "sabor": [["limon"], ["naranja"], ["fresa"], ["vainilla"], ["chocolate"], ["cherry"]],
    "presentacion": [["lata"], ["botella"], ["sachet"], ["caja"], ["bolsa"]]
  } }
```

- Cada dimensión (`azucar`, `tipo`, `sabor`, `presentacion`) es una lista de valores; cada valor es
  una lista de sinónimos y su primer elemento es el nombre canónico.
- **Clave de variantes** guardada en `producto_grupo.variantes`: pares `dimension=valorCanonico`
  ordenados por dimensión y unidos con `|` (por ejemplo `azucar=zero|presentacion=lata`); `''` si
  no hay ninguna (`DECISIÓN PROPUESTA` #22).
- Una variante reconocida y un término genérico **no cuentan** en el resto del nombre.
- **`palabrasVacias` (v5, `DECISIÓN PROPUESTA` #31):** clave opcional, una lista de textos. Esas
  palabras no cuentan en la regla de palabras y números (sección S), pero siguen en
  `resto_normalizado`. Valor inicial:
  `["de", "del", "la", "el", "los", "las", "con", "y", "en", "para", "al", "a"]`. Si la clave
  falta, no se ignora ninguna palabra.
- **Envase en un solo producto (v5, `DECISIÓN PROPUESTA` #30):** si un producto tiene la dimensión
  `presentacion` y el otro no, son compatibles. La clave de variantes del grupo conserva la del
  producto que lo creó.

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| D1 Genérico quitado | "gaseosa" en `terminosGenericos` | "Gaseosa Coca-Cola 1,5 L" tiene `resto_normalizado` vacío | ADR-0005 paso 4 |
| D2 Sin diccionarios | Las claves `terminosGenericos` y `variantes` no existen | Funciona (no son obligatorias); G1 deja de agrupar, porque el resto "gaseosa" no queda vacío | `DECISIÓN PROPUESTA` #21 |
| D3 Diccionario inválido | `terminosGenericos` no es una lista de textos no vacíos, o `variantes` no tiene la forma del ejemplo | Código ≠ 0 y un log `error` que nombra la clave, sin pedir ninguna web | Caso E2 de HU-01; `DECISIÓN PROPUESTA` #21 |
| D4 Sin código | Revisión de `scraper/` y `shared/` | Ningún término genérico, variante ni marca escrito en el código | PRD RNF "Configuración"; ADR-0010 |
| D5 Palabras vacías inválidas | `palabrasVacias` existe pero no es una lista de textos no vacíos | Código ≠ 0 y un log `error` que nombra `palabrasVacias`, sin pedir ninguna web | Caso E2 de HU-01; `DECISIÓN PROPUESTA` #31 |

### P. Un precio por comercio (criterio 6)

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| P1 Las dos filas siguen | Wong con dos publicaciones del mismo grupo, una con `precio_regular` 6.00 sin oferta y otra con `precio_regular` 7.00 y `precio_oferta` 5.50 | Las dos filas de `publicacion` siguen guardadas, con el mismo `grupo_id` y sus precios sin cambios | Crit. 6; PRD Supuesto 3 |
| P2 Fuera de HU-02 | La selección del menor `precioComparacion` por comercio | **No se entrega ni se prueba en HU-02.** HU-02 solo entrega los datos (G7 y P1). La selección se contrata y se prueba en `CONTRATO-HU-04` | Decisión 13; crit. 6; RN-7; TDD "Valores derivados" |

### R. Persistencia, resiliencia y repetición

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| R1 Todo o nada por comercio | El guardado o la agrupación de un comercio falla a mitad | Ninguna fila de `publicacion` de ese comercio cambia (ni precios, ni `fecha_captura`, ni `grupo_id`) y no queda ningún `producto_grupo` creado por ese comercio. El fallo va a la DLQ como en el caso C3 de HU-01 | Decisión 9 de HU-01; crit. 6 de HU-01; ADR-0011; `DECISIÓN PROPUESTA` #6 (la agrupación va dentro de la misma transacción) |
| R2 Aislamiento | 1 de 3 comercios falla | Los otros 2 quedan guardados **y agrupados** | Caso C4 de HU-01 |
| R3 Repetir la ejecución | Dos ejecuciones seguidas con las mismas webs | La segunda no crea ningún `producto_grupo` nuevo y ninguna publicación cambia de `grupo_id` | `DECISIÓN PROPUESTA` #7 |
| R4 Publicación ya agrupada | La web cambia el precio de una publicación que ya tiene `grupo_id` | Se actualizan sus precios y `fecha_captura` (caso B3 de HU-01); conserva su `grupo_id` | Caso B3 de HU-01; `DECISIÓN PROPUESTA` #7 |
| R5 Publicaciones previas de HU-01 | `publicacion` con filas de HU-01 con `grupo_id` nulo | Quedan agrupadas en la primera ejecución de `npm run scrape:local` posterior a la migración | Decisión 11 de HU-01 (grupo nulo hasta HU-02); `DECISIÓN PROPUESTA` #8 |
| R6 Producto que ya no aparece | Una publicación agrupada que hoy no publica la web | Su fila y su `grupo_id` se conservan sin cambios; el grupo no se borra | Caso B4 y decisión 6 de HU-01 |
| R7 Resumen de agrupación | Cualquier ejecución | Por cada comercio guardado, un log `info` con `message` = `"Agrupación terminada"`, `comercio` (slug), `gruposCreados` (grupos nuevos creados en esa ejecución para ese comercio) y `publicacionesAgrupadas` (publicaciones de ese comercio cuyo `grupo_id` pasó de nulo a no nulo en esa ejecución, sean las que crearon un grupo o las que se unieron a uno; **no** cuenta las que ya tenían grupo; decisión 26). El log final de HU-01 (`"Actualización diaria terminada"`) no cambia | Caso E3 de HU-01; `DECISIÓN PROPUESTA` #9 |

### I. Base de datos y plantilla

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| I1 Tabla de grupos | Migración nueva en `db/migrations/` | Crea `producto_grupo` con las columnas de "Nombres que no se negocian". **No** crea `categoria` ni `categoria_id` (decisión 14) | TDD modelo de datos; decisión 14 |
| I2 Columna nueva | Misma migración | Agrega `publicacion.nombre_normalizado` | TDD modelo de datos |
| I3 Clave foránea | Misma migración | `publicacion.grupo_id` pasa a referenciar `producto_grupo (id)`. Se agrega sin bloquear (restricción creada `NOT VALID` y luego validada, o equivalente) | Comentario de la migración de HU-01; `CLAUDE.md` §9; `DECISIÓN PROPUESTA` #10 |
| I4 Índices | Misma migración | Índice sobre (`marca_normalizada`, `tamano_valor`, `tamano_unidad`, `multiplo`, `variantes`) e índice GIN de trigramas sobre `resto_normalizado`, creados con `CONCURRENTLY` | TDD modelo de datos; ADR-0005; `CLAUDE.md` §9 |
| I5 Extensión | Misma migración | `CREATE EXTENSION IF NOT EXISTS pg_trgm` | ADR-0005 |
| I6 No bloqueante | Revisión de la migración | Ninguna sentencia toma un bloqueo de tabla que impida leer o escribir `publicacion` mientras corre | `CLAUDE.md` §9 |
| I7 Sin valores fijos | Revisión de `scraper/` y `shared/` | Ningún umbral ni diccionario (marcas, términos genéricos, variantes) escrito en el código; llegan por configuración | Crit. de HU-01 sobre configuración; PRD RNF |
| I8 Reversible | `down` de la migración | Deshace lo que hizo `up` sin borrar `comercio` ni `publicacion` | Patrón de la migración de HU-01 |

## Nombres que no se negocian

Se conservan sin cambio los de `CONTRATO-HU-01.md` (`comercio`, `publicacion` y sus columnas,
`npm run scrape:local`, variables `SCRAPING_*`, `COMERCIOS_CONFIG_PATH`, campos de la DLQ y de log,
mensaje `"Actualización diaria terminada"`). HU-02 solo **agrega**:

| Tipo | Valor exacto |
|---|---|
| Tabla | `producto_grupo` (`id`, `nombre_display`, `marca_normalizada` nula, `tamano_valor` nulo, `tamano_unidad` nula, `multiplo` (1 si no es multipaquete; `DECISIÓN PROPUESTA` #17), `variantes` (texto, `''` si no hay; `DECISIÓN PROPUESTA` #22), `resto_normalizado`). Sin `categoria_id` (decisión 14: llega con HU-03) |
| Claves opcionales del JSON de comercios | `marcas` (lista de textos; decisión 15), `terminosGenericos` (lista de textos), `variantes` (objeto; sección D; `DECISIÓN PROPUESTA` #21) y `palabrasVacias` (lista de textos; v5, `DECISIÓN PROPUESTA` #31) |
| Parámetro en AWS | `/comparador/{entorno}/UMBRAL_SIMILITUD` (decisión 16) |
| Valores de `tamano_unidad` | `ml`, `g`, `u` |
| Columna nueva de `publicacion` | `nombre_normalizado` |
| Columna existente de `publicacion` | `grupo_id` (ahora con clave foránea a `producto_grupo (id)`) |
| Extensión | `pg_trgm` |
| Variable | `UMBRAL_SIMILITUD` (valor inicial `0.6`) |
| Mensaje de log | `"Agrupación terminada"` con `comercio`, `gruposCreados`, `publicacionesAgrupadas` |
| Comando (v5) | `npm run db:reagrupar` (decisión 32) |
| Mensaje de log (v5) | `"Reagrupación terminada"` con `publicacionesReagrupadas`, `gruposCreados`, `gruposEliminados` |

## Rutas de cada rol

| Rol | Rutas | Origen |
|---|---|---|
| TESTER | `tests/**` (incluidos los servidores falsos VTEX y `tests/fixtures/**`), `jest.config.js`, `informes/TESTER-*.md` | `CLAUDE.md` § Propiedad de rutas |
| DEV | `scraper/**`, `shared/**`, `db/**`, `infra/**`, `package.json`, `package-lock.json`, `.env.example`, configuración de lint, `informes/DEV-*.md` | `CLAUDE.md` § Propiedad de rutas |
| LEAD / humano | `contratos/**` | Decisión 1 de HU-01 |

## Avisos de contexto

- **Migración de base de datos:** HU-02 crea una tabla, agrega una columna y una clave foránea y
  crea índices. `CLAUDE.md` exige confirmación humana antes de ejecutarla y que sea no bloqueante.
  Crear `pg_trgm` puede requerir un usuario con más permisos que `comparador_app`: lo aplica el
  humano (igual que la decisión 29 de HU-01).
- **Base de pruebas:** como en HU-01, las pruebas de integración usan `comparador_test`, creada y
  migrada por el humano. Mientras no tenga esta migración, esas pruebas quedan `NO EJECUTADAS`.
- **Conflicto entre el ADR-0005 y el criterio 2 (resuelto, decisión 20):** con "el resto del nombre"
  el ejemplo del criterio 2 daba similitud 0. El ADR-0005 se enmendó el 2026-12-08 (estrategia
  híbrida): "gaseosa" es un término genérico, los dos restos quedan vacíos y, con marca y tamaño
  iguales, se agrupan (E1). Las similitudes de E5 son cálculos a mano: el TESTER las confirma con
  `pg_trgm`.
- **Búsqueda (HU-03):** el índice GIN de esta HU es sobre `resto_normalizado`, no sobre el nombre
  completo. El ADR-0006 dice que reutiliza el índice de la agrupación: hay que revisarlo antes de
  HU-03 (pregunta 5).
- **Riesgo conocido (ADR-0005, trade-off de calidad):** al priorizar evitar falsos positivos, un
  diccionario incompleto o un nombre mal escrito deja el mismo producto en dos grupos; el contrato
  no lo evita. Lo que se evita es agrupar productos distintos.
- **Orden de comercios:** el primer comercio que se guarda crea los grupos; cambiar el orden de
  proceso puede cambiar qué `nombre_display` queda, no qué publicaciones se agrupan.
- **Datos reales:** las pruebas usan webs falsas. La calidad del agrupamiento con datos reales
  (umbral de 0.6) queda `NO VERIFICADO` hasta una verificación manual aparte.
- **Deuda y patrones:** `DEUDA.md` y `PATRONES.md` no existen en el proyecto.

## Decisiones propuestas (no venían en la tarea)

| # | Decisión | Por qué hace falta | Estado |
|---|---|---|---|
| 1 | La agrupación corre dentro de `npm run scrape:local`, al guardar cada comercio; no hay comando nuevo | ADR-0005 dice "al guardar", pero la HU no dice cómo se observa | Aprobada (humano, 2026-12-08) |
| 2 | Tabla de equivalencias de unidades (sección N) | El PRD solo da el ejemplo de litros y mililitros | Aprobada (humano, 2026-12-08) |
| 3 | `nombre_normalizado` = minúsculas, sin tildes, signos como espacio, espacios colapsados y recortados | El criterio 1 no fija el formato exacto que el TESTER debe verificar | Aprobada (humano, 2026-12-08) |
| 4 | Empate de similitud: gana el grupo de menor `id` | Sin regla, el resultado depende del orden interno | Aprobada (humano, 2026-12-08) |
| 5 | `UMBRAL_SIMILITUD` debe ser un número entre 0 y 1 (inclusive) | `similarity()` devuelve valores entre 0 y 1 | Aprobada (humano, 2026-12-08) |
| 6 | La agrupación de un comercio va en la misma transacción que sus publicaciones | La decisión 9 de HU-01 dice "todo o nada por comercio" y no cubre los grupos | Aprobada (humano, 2026-12-08) |
| 7 | Una publicación conserva el `grupo_id` que ya tiene: no se reagrupa al repetir ni cuando cambian sus precios o su nombre | Sin regla, repetir la ejecución podría duplicar o mover grupos | Aprobada (humano, 2026-12-08) |
| 8 | Las publicaciones de HU-01 con `grupo_id` nulo se agrupan en la siguiente ejecución del comando | La decisión 11 de HU-01 las dejó sin grupo | Aprobada (humano, 2026-12-08) |
| 9 | Log `info` "Agrupación terminada" por comercio | Señal observable de que la agrupación corrió | Aprobada (humano, 2026-12-08) |
| 10 | La clave foránea `grupo_id → producto_grupo` se agrega en esta HU, sin bloqueo | La migración de HU-01 la dejó pendiente a propósito | Aprobada (humano, 2026-12-08) |
| 21 | Diccionarios `terminosGenericos` y `variantes` como claves opcionales del JSON de comercios, con el formato y los valores iniciales de la sección D; inválidos = error de configuración; sinónimos por valor | La decisión 20 pide diccionarios configurables sin fijar dónde viven ni su formato | Aprobada (humano, 2026-12-08) |
| 22 | Columna `producto_grupo.variantes` (texto) con la clave de variantes `dimension=valor` ordenada y unida con `\|` | Hace falta una clave observable y comparable por igualdad | Aprobada (humano, 2026-12-08) |
| 23 | Con ambos restos vacíos se agrupa solo si la marca no es nula | La decisión 20 pide que un resto vacío no agrupe por sí solo; sin marca no hay identidad | Aprobada (humano, 2026-12-08) |
| 24 | Una variante presente en un solo producto los hace incompatibles ("Coca Cola" contra "Coca Cola Sin Azúcar") | Es la única forma de cumplir "Coca Cola 1.5L" contra "Coca Cola Zero 1.5L" = no agrupar | Aprobada (humano, 2026-12-08) |
| 25 | La presentación comercial (lata, botella, sachet, caja, bolsa) es una dimensión del diccionario de variantes | La decisión 20 la nombra; el multipaquete ya se resuelve con `multiplo` | Aprobada (humano, 2026-12-08) |
| 17 | Un multipaquete se reconoce por `N x <tamaño>`, `xN` o `pack N`; `producto_grupo.multiplo` guarda N (1 si no es multipaquete) y entra en la clave de candidatos. "6 unidades" sin tamaño por unidad **no** es multipaquete | La decisión 12 pide que un multipaquete sea otro producto, pero `tamano_unidad` solo admite `ml`, `g`, `u` | Aprobada (humano, 2026-12-08) |
| 18 | Marca inferida: la de la web gana; si hay varias en la lista gana la de texto más largo; se busca por palabras completas normalizadas; una lista `marcas` inválida es error de configuración | La decisión 15 no fija cómo se compara la lista con el nombre | Aprobada (humano, 2026-12-08) |
| 28 | **Regla de palabras y números (v5):** con los dos restos con contenido, se agrupa solo si tienen el mismo conjunto de palabras (quitando `palabrasVacias`) y la misma lista de números. Después se aplica `similarity()` contra el umbral, como antes | Con datos reales, una palabra distinta da una similitud de 0.76 a 0.87, y "6 porciones" contra "10 porciones" da 0.83. El umbral no separa esos casos de los correctos (sección S) | Aprobada (humano, 2026-12-09) |
| 29 | Multipaquete escrito con una palabra: `twopack` = 2, `tripack` = 3, `fourpack` = 4, `sixpack` = 6. También cuenta `paquete N` junto a un tamaño por unidad. El número va a `multiplo`, igual que en la decisión 17 | Con datos reales, "Sixpack Leche Gloria 390g" quedó en el mismo grupo que la lata suelta | Aprobada (humano, 2026-12-09): cada palabra es una cantidad distinta y, por tanto, otro producto (caso S13) |
| 30 | Un **envase** (`presentacion`) que está en un solo producto **no** lo hace distinto, y no cuenta en el resto. Dos envases distintos (lata contra botella) sí lo hacen distinto. Ajusta la decisión 24 solo para esta dimensión | Los comercios suelen omitir el envase: "Arroz Superior Paisana Bolsa 5kg" contra "Arroz Superior Paisana 5kg" | Aprobada (humano, 2026-12-09) |
| 31 | Clave opcional `palabrasVacias` (lista de textos) en el JSON de comercios, con el valor inicial de la sección D. Si es inválida, es un error de configuración. "sin" **no** es palabra vacía | La regla 28 necesita ignorar "de", "con", "y"…, y `CLAUDE.md` prohíbe escribir listas de configuración en el código | Aprobada (humano, 2026-12-09) |
| 32 | Comando `npm run db:reagrupar` que rehace los grupos existentes con la regla v5, sin bloquear tablas (sección RG). Los `id` de algunos grupos pueden cambiar | Pregunta 1 de la v5: la decisión 7 deja fijos los grupos ya formados | Aprobada (humano, 2026-12-09, opción a) |
| 33 | Se acepta que la regla v5 deje separados algunos productos iguales escritos distinto ("atún en aceite" y "en aceite vegetal"). Se corrigen agregando la palabra a `terminosGenericos` o `palabrasVacias`, sin cambiar código | Pregunta 2 de la v5 | Aprobada (humano, 2026-12-09) |
| 34 | **Aclaración v5.1, D4:** el nombre de la dimensión `presentacion` puede ir escrito en el código, porque lo fija la decisión 30. D4 sigue prohibiendo escribir en el código los **valores** (términos, variantes y marcas) | Pregunta 1 del DEV (v5) | Pendiente (humano); aplicada por el LEAD |
| 35 | **Aclaración v5.1, decisión 29:** `twopack`, `tripack`, `fourpack` y `sixpack` cuentan como multipaquete aunque el nombre no tenga tamaño por unidad. Solo `paquete N` exige un tamaño | Pregunta 2 del DEV (v5) | Pendiente (humano); aplicada por el LEAD |
| 36 | **Aclaración v5.1, RG2:** "desde cero" significa procesar por `comercio_id` ascendente y, dentro de cada comercio, por `publicacion.id` ascendente (orden determinista; la decisión 27 no lo fija para `scrape:local`) | Pregunta 3 del DEV (v5); los datos del TESTER no dependen del orden | Pendiente (humano); aplicada por el LEAD |
| 37 | **Aclaración v5.1, RG1 y RG5:** `db:reagrupar` puede reusar un grupo existente (el que comparta más publicaciones) y actualizar sus columnas de `producto_grupo` como quedarían desde cero. Un grupo reusado no cuenta en `gruposCreados` ni en `gruposEliminados` | Pregunta 4 del DEV (v5) | Pendiente (humano); aplicada por el LEAD |

### Decisiones del humano (respuestas a la v1)

| # | Decisión | Estado |
|---|---|---|
| 11 | ~~Se compara el `nombre_normalizado` completo~~ | **Reemplazada por la 20** (humano, 2026-12-08) |
| 12 | Sin marca y sin tamaño se agrupan entre sí; los multipaquetes son otros productos (pregunta 2 de v1) | Aprobada (humano, 2026-12-08) |
| 13 | HU-02 entrega solo los datos del criterio 6; la selección del menor va en HU-04 (pregunta 3 de v1) | Aprobada (humano, 2026-12-08) |
| 14 | `categoria` y `categoria_id` se difieren a HU-03 (pregunta 5 de v1) | Aprobada (humano, 2026-12-08) |
| 15 | Marcas por una clave opcional `marcas` del JSON de comercios (pregunta 6 de v1) | Aprobada (humano, 2026-12-08) |
| 16 | Parámetro `/comparador/{entorno}/UMBRAL_SIMILITUD` (pregunta 7 de v1) | Aprobada (humano, 2026-12-08) |
| 20 | Estrategia híbrida del ADR-0005 (enmendado 2026-12-08): términos genéricos, variantes incompatibles que impiden agrupar, reglas de resto vacío, `similarity()` del resto, prioridad a evitar falsos positivos. Reemplaza a la 11 | Aprobada (humano, 2026-12-08) |
| 26 | `publicacionesAgrupadas` cuenta las publicaciones del comercio que recibieron grupo en esa ejecución (de nulo a no nulo) | Pregunta 2 del TESTER | Aprobada (humano, 2026-12-08) |
| 27 | No se fija el orden de procesamiento de los comercios; `nombre_display` se verifica contra cualquier publicación del grupo | Pregunta 3 del TESTER; en AWS cada comercio es un mensaje de SQS | Aprobada (humano, 2026-12-08) |
| 19 | `nombre_display` de un grupo nuevo = `nombre_original` de la publicación que lo crea (pregunta 4 de v1) | Aprobada (humano, 2026-12-08) |

## Fuera del contrato (decide el DEV)

- Cómo se normaliza (Node o SQL), cómo se extrae el tamaño y la marca, y la estructura de módulos.
- Las consultas SQL, los nombres de índices y el orden de las columnas de los índices.
- Cómo se ajusta el rendimiento de la comparación, respetando ADR-0005 y ADR-0010.

## Preguntas abiertas para el humano


**Respondidas en la v5 (2026-12-09):** pregunta 1 → opción (a), decisión 32; pregunta 2 → aceptada, decisión 33.

1. **¿Qué pasa con los grupos que ya existen?** La decisión 7 dice que una publicación conserva su
   `grupo_id` para siempre, así que los grupos mal formados de `comparador_dev`, y de producción
   cuando haya, no se corrigen solos.
   - **(a) Recomendada.** Un comando nuevo, `npm run db:reagrupar`, que vacía `grupo_id`, borra los
     grupos que quedan sin publicaciones y vuelve a agrupar con la regla v5, por comercio y en lotes,
     sin bloquear tablas. Contra: cambian los `id` de algunos productos, y un enlace guardado a
     `/producto/{id}` puede dar 404.
   - **(b)** Solo los datos nuevos usan la regla v5, y los grupos actuales quedan como están.
   - **(c)** Se vacía la base y se vuelve a scrapear. Sirve en local, porque no hay producción.
2. **¿Cuántos falsos negativos se aceptan?** En `comparador_dev` hay 1629 pares de publicaciones de
   comercios distintos que hoy están en el mismo grupo. Con la regla v5, **881 siguen juntos y 748 se
   separan**: quedan 635 grupos con comparación y se separan 167. La mayoría de las separaciones son
   correctas: sabores, porciones, *sixpack* contra unidad, "light". Una minoría separa al mismo
   producto escrito de otra forma: "atún en aceite" y "en aceite vegetal", "aceite capilar" y
   "aceite". Estos casos se corrigen agregando la palabra al diccionario (`terminosGenericos` o
   `palabrasVacias`), sin cambiar código. ¿Se acepta ese costo (principio "ante la duda no se
   agrupa")?

**Fuera de este contrato:** el ADR-0005 dice que la decisión la toma `similarity()`. La v5 pone antes
una regla dura, así que el ADR-0005 necesita una enmienda (ARCH o humano). No bloquea al TESTER ni
al DEV si el humano aprueba la decisión 28.

**De la v4:** el humano aprobó el contrato completo, con los valores iniciales de la
sección D tal como están escritos (sin agregar los cinco rubros como genéricos, sin `original` como
"sin variante" y con la presentación comercial como variante). Quedan **fuera de este contrato**,
sin bloquear a TESTER ni DEV:

- Revisar el ADR-0006 antes de HU-03: el índice GIN de esta HU es sobre `resto_normalizado`.
- Registrar las variantes en el PRD (v1.3) y agregar el criterio 8 en Jira KAN-2.
- Los diagramas de `docs/diagramas/` y `SPRINT0.md` conservan el esquema anterior de agrupación.

## Changelog

| Versión | Fecha | Cambio | Motivo | Aprobado por |
|---|---|---|---|---|
| v1 | 2026-12-08 | Versión inicial | Inicio de HU-02 (KAN-2) tras cerrar HU-01 | — |
| v2 | 2026-12-08 | Decisiones 11–16 y 19: texto de comparación completo; sin marca y sin tamaño se agrupan, multipaquetes aparte (casos G9–G12, `multiplo`); criterio 6 solo datos (P2); sin `categoria` (I1); marcas por clave opcional `marcas` (sección M); parámetro `/comparador/{entorno}/UMBRAL_SIMILITUD` (U3); `nombre_display` (G6). Decisiones propuestas 17 y 18 | Respuestas del humano a la v1 | Humano (decisiones 11–16 y 19); propuestas 1–10, 17 y 18 en revisión |
| v2 (rev.) | 2026-12-08 | El ADR-0005 se mantiene: se compara el resto del nombre (decisión 20, reemplaza a la 11). G1 queda bloqueado (pregunta 1) | Decisión del humano | Humano |
| v3 | 2026-12-08 | Estrategia híbrida del ADR-0005 enmendado: algoritmo en 7 pasos, claves duras con `multiplo` y variantes, secciones V, E y D, G1 desbloqueado, índices y columnas ajustados, decisión 20 reemplazada, decisiones propuestas 21–25 | Decisión del humano (enmienda del ADR-0005, resolución del conflicto con el criterio 2) | Humano (decisión 20 y propuestas 1–10, 17, 18 y 21–25) |
| v4 | 2026-12-08 | R7: qué cuenta `publicacionesAgrupadas` y `gruposCreados`; G6 sin orden fijo de comercios; decisiones 26 y 27 | Preguntas 2 y 3 del TESTER (informe `TESTER-HU-02.md`) | Humano |
| v5 | 2026-12-09 | Regla de palabras y números iguales (sección S, decisión 28), multipaquetes escritos con una palabra (decisión 29), envase presente en uno solo (decisión 30), `palabrasVacias` (decisión 31), comando `db:reagrupar` (sección RG, decisión 32) y falsos negativos aceptados (decisión 33) | Calidad con datos reales: grupos mezclados en `comparador_dev` (612, 1079, 67) y la comparación de HU-04 los muestra como un mismo producto | Humano (2026-12-09) |
| v5.1 | 2026-12-09 | Aclaraciones 34–37 (D4 y `presentacion`; multipaquete en una palabra sin tamaño; orden de "desde cero" en RG2; reuso de grupos en `db:reagrupar`). Sin cambio de comportamiento observable | Preguntas 1–4 del DEV (v5) | Pendiente (humano) |
