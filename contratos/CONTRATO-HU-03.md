# CONTRATO — HU-03 Buscar productos

**Tipo:** Feature
**Versión:** v3.1
**Estado:** Aprobado (2026-12-08, humano)
**Origen:** [`hus/HU-03-buscar-productos.md`](../hus/HU-03-buscar-productos.md)
(PRD v1.2, CAMBIO-01) · Jira [KAN-3](https://grupo4aifirst.atlassian.net/browse/KAN-3)

> Las líneas marcadas `DECISIÓN PROPUESTA` no vienen de la HU, del PRD, del TDD ni de un ADR.
> El humano las aprobó todas el 2026-12-08 (la decisión 15 con el cambio de la v3: lista `marcas` en la
> respuesta).

---

## Paquete de contexto

| Fuente | Por qué entra |
|---|---|
| HU-03, criterios 1–8 | Historia y criterios de aceptación (la HU no trae escenarios Gherkin) |
| PRD v1.2: "Alcance — Incluye", RN-7, Supuestos 2 y 3 | Búsqueda por nombre, marca o categoría; precio para comparar; precio con más de 24 h se muestra igual |
| PRD v1.2: "Requisitos no funcionales" y "Puntos abiertos" 1 | Web pública; disponibilidad; el filtro por distancia en km está **fuera** de esta HU (punto abierto) |
| TECH-DESIGN: "Modelo de datos", "Valores de configuración iniciales" y "Búsqueda de productos (HU-03)" | `producto_grupo`, `publicacion`, `categoria`; umbral de búsqueda 0.3 y 20 resultados por página; criterios técnicos |
| ADR-0006 | Búsqueda en PostgreSQL con `unaccent` y `pg_trgm`; filtros por igualdad sobre columnas normalizadas |
| ADR-0007 | `GET /v1/productos?q=&marca=&categoria=&page=` y `GET /v1/categorias`; contrato `openapi.yaml` escrito primero |
| ADR-0008 | La web es una SPA en React + Vite que consume la API; la URL de la API entra por variable de entorno |
| ADR-0010 | El umbral de búsqueda y los valores de negocio van en configuración (Parameter Store), no en el código |
| `openapi.yaml` v0.1.0-sprint0 | Hoy solo describe `GET /v1/health`; los esquemas de HU-03 se agregan a este archivo |
| `CONTRATO-HU-01.md` v6 y `CONTRATO-HU-02.md` v4 | Tablas `comercio`, `publicacion` y `producto_grupo` y sus columnas, `grupo_id`, agrupación al guardar; decisión 14 de HU-02: `categoria` y `categoria_id` se difieren a HU-03 |
| `CONTRATO-DEPLOY-01.md` v3.2 (B2, B3 y D10) | Las funciones de la API leen su credencial de `/comparador/${Entorno}/db/api` (usuario `comparador_api`, solo `SELECT`) y parámetros por entorno |
| `SPRINT0.md`, DoD 18–20 y `web/src/pages/SearchPage.jsx` | Maquetado estático de `/buscar` que **esta HU reemplaza** (ver "Avisos de contexto") |
| `api/src/devServer.js` y `api/src/handlers/health.js` | Patrón del servidor local y del handler (evento de API Gateway HTTP API, payload 2.0) |
| `CLAUDE.md` | Rutas de cada rol; migraciones no bloqueantes y con confirmación; sin valores fijos; retries y DLQ no aplican (lectura) |

No entran: ADR-0004 y ADR-0005 (la agrupación ya la entrega HU-02; aquí solo se **lee**), ADR-0011
(no hay escritura asíncrona en la API) y HU-04 (`/v1/productos/{id}/precios` y la comparación).

## Interfaz observable

1. **`GET /v1/productos`** (público, sin autenticación): búsqueda de productos agrupados.
2. **`GET /v1/categorias`** (público): lista para el filtro.
3. **La página `/buscar` de la web** (SPA React + Vite), que consume las dos rutas.
4. **Las tablas `producto_grupo`, `publicacion`, `comercio` y `categoria`** de PostgreSQL, que el
   TESTER prepara con datos de prueba (por `INSERT`) para verificar la API.
5. **`openapi.yaml`** (v0.2.0): lo escribe el LEAD con los esquemas de HU-03 al aprobarse este contrato
   (ADR-0007), y las respuestas se validan contra él.
6. **`infra/template.yaml`**, verificada por revisión y `sam validate` (sin despliegue).

## Comportamiento

### A. Validación de la entrada (criterio 8)

**Entrada:** `GET /v1/productos?q=<término>&marca=<marca>&categoria=<categoría>&page=<n>`

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| A1 Sin término | `GET /v1/productos` (sin `q`) | **400** `{ "message": "El término de búsqueda debe tener entre 2 y 100 caracteres." }` | Crit. 8; TDD HU-03 viñeta 5 |
| A2 Término vacío | `q=` y `q=%20%20` (solo espacios) | **400** con el mismo cuerpo que A1 | Crit. 8 |
| A3 Un solo carácter | `q=a` | **400** con el mismo cuerpo | Crit. 8 |
| A4 Dos caracteres | `q=le` | **200** (se ejecuta la búsqueda; el resultado puede ser vacío) | Crit. 8 |
| A5 Espacios alrededor | `q=%20leche%20` | **200** y el mismo resultado que `q=leche` (el término se recorta) | `DECISIÓN PROPUESTA` #1 |
| A6 Término largo | `q` de más de 100 caracteres (ya recortado) | **400** con el mismo cuerpo que A1 | `DECISIÓN PROPUESTA` #1 |
| A7 Página inválida | `page=0`, `page=-1`, `page=abc` y `page=1.5` | **400** `{ "message": "El parámetro page debe ser un entero mayor o igual que 1." }` | `DECISIÓN PROPUESTA` #2 |
| A8 Página por defecto | Sin `page` | Se responde la página 1 | `DECISIÓN PROPUESTA` #2 |

### B. Qué productos devuelve (criterios 2, 3, 4 y 5)

**Normalización** (del término y de los textos, igual que N7 de HU-02): minúsculas, sin tildes, los
signos se tratan como espacios, espacios simples y sin espacios al inicio ni al final.

**Regla de coincidencia** (`DECISIÓN PROPUESTA` #3, ADR-0006): un grupo coincide con el término si el
término normalizado está **contenido** en el nombre del grupo (`nombre_display`), en su marca
(`marca_normalizada`) o en el nombre normalizado de su categoría, **o** si la similitud de trigramas
(`pg_trgm`) entre el término y el nombre es **mayor o igual** que `UMBRAL_BUSQUEDA` (valor inicial
`0.3`).

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| B1 Por nombre | Grupos "Leche Gloria Entera 400 g", "Leche Laive 1 L" y "Arroz Costeño 1 kg"; `q=leche` | Los dos grupos de leche; el de arroz no aparece | Crit. 2; ADR-0006 |
| B2 Mayúsculas y tildes | Grupo "Azúcar Rubia 1 kg"; `q=azucar` y `q=AZÚCAR` | El grupo aparece en las dos | Crit. 5; TDD HU-03 viñeta 2 |
| B3 Palabra parcial | Grupo "Leche Gloria Entera 400 g"; `q=lech` | El grupo aparece | Crit. 2; ADR-0006 (alternativas) |
| B4 Signos | Grupo "Coca-Cola 1.5 L"; `q=coca cola` | El grupo aparece | Crit. 2 y 5; `DECISIÓN PROPUESTA` #3 |
| B5 Por marca | Grupos con `marca_normalizada` `gloria`; `q=Gloria` | Aparecen los productos de esa marca, aunque su nombre no diga "gloria" | Crit. 3 |
| B6 Por categoría en el término | Grupos de la categoría "Lácteos"; `q=lacteos` | Aparecen los productos de esa categoría | PRD (búsqueda por categoría); `DECISIÓN PROPUESTA` #3 |
| B7 Tolerancia a errores | Un par de término y nombre con similitud intermedia (el TESTER la elige y la calcula con `pg_trgm`) | Con `UMBRAL_BUSQUEDA` por debajo de esa similitud el grupo aparece; por encima no | ADR-0006; TDD "Valores de configuración iniciales" |
| B8 Sin coincidencias | `q=zzzzz` | **200** con `productos` vacío y `total` = 0 | Crit. 7; TDD HU-03 viñeta 6 |
| B9 Caracteres especiales | `q=%25_%27` (`%`, `_` y `'`) | **200**, sin error; los caracteres no actúan como comodines. Como los signos se normalizan a espacios, un término formado solo por signos no coincide con nada: `productos` vacío, `total` 0 y `marcas` `[]` (v3.1, decisión 16) | `DECISIÓN PROPUESTA` #1 |
| B10 Sin autenticación | Petición sin ninguna cabecera de autorización | **200** | Crit. 1; TDD HU-03 viñeta 1 |

### C. Filtros (criterios 3 y 4)

Se filtra por **igualdad** sobre el valor normalizado (ADR-0006), después de la regla de B.

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| C1 Marca | `q=leche&marca=Gloria` | Solo grupos cuya `marca_normalizada` es `gloria`; `marca=GLORIA` y `marca=gloria` dan lo mismo | Crit. 3; TDD HU-03 viñeta 3 |
| C2 Categoría | `q=leche&categoria=Lácteos` | Solo grupos de esa categoría; `categoria=lacteos` da lo mismo | Crit. 4; TDD HU-03 viñeta 3 |
| C3 Los dos | `q=leche&marca=Gloria&categoria=Lácteos` | Solo grupos que cumplen los dos | Crit. 3 y 4 |
| C4 Filtro sin coincidencias | `q=leche&marca=NoExiste` | **200** con `productos` vacío | Crit. 7 |
| C5 Filtro sin término | `marca=Gloria` (sin `q`) | **400** (el término sigue siendo obligatorio) | Crit. 8; `DECISIÓN PROPUESTA` #4 |

### D. Cada resultado (criterio 6)

Respuesta de A y B: `200 application/json`.

```json
{
  "productos": [
    { "id": "130", "nombre": "Leche Gloria Entera Lata 400 g", "marca": "Gloria",
      "tamano": "400 g", "precioMin": 4.9, "cantidadComercios": 3 }
  ],
  "marcas": ["Gloria"],
  "total": 1,
  "pagina": 1,
  "porPagina": 20
}
```

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| D1 Campos | Cualquier resultado | Exactamente `id`, `nombre`, `marca`, `tamano`, `precioMin` y `cantidadComercios`. `id` es **texto** (el `id` del grupo); `precioMin` es un **número** en soles (RN-1), sin símbolo | Crit. 6; ADR-0007; `DECISIÓN PROPUESTA` #5 |
| D2 Precio para comparar | Un grupo con una publicación de `precio_regular` 6.00 sin oferta y otra de `precio_regular` 7.00 con `precio_oferta` 5.50 en comercios distintos | `precioMin` = 5.5 | Crit. 6; RN-7; TDD "Valores derivados" |
| D3 Cantidad de comercios | Un grupo con publicaciones de Wong, Plaza Vea y Metro | `cantidadComercios` = 3 | Crit. 6; TDD "Valores derivados" |
| D4 Un precio por comercio | Un grupo con dos publicaciones del mismo comercio, de 6.00 y 5.00 | `cantidadComercios` cuenta ese comercio **una** vez y `precioMin` = 5 | Crit. 6 de HU-02; PRD Supuesto 3 |
| D5 Comercios inactivos | Un grupo cuyas publicaciones son de un comercio con `activo` = false | Ese comercio no cuenta ni aporta precio; si no queda ninguno, el grupo no aparece | `DECISIÓN PROPUESTA` #6 |
| D6 Precio antiguo | Una publicación con `fecha_captura` de hace más de 24 h | Se usa igual (el aviso de antigüedad es de HU-04) | PRD Supuesto 2 |
| D7 Tamaño | `tamano_valor` y `tamano_unidad` del grupo | Texto: valores menores que 1000 en `ml` o `g` tal cual; desde 1000 se convierte a `L` o `kg` (1500 ml → `"1.5 L"`, 1000 g → `"1 kg"`); `u` → `"6 u"`; `multiplo` mayor que 1 → `"6 x 330 ml"`; sin tamaño → `null` | `DECISIÓN PROPUESTA` #5; SPRINT0 DoD 19 |
| D8 Marca | `marca_display` del grupo | Texto de la marca tal como la escribe el comercio (por ejemplo `"Gloria"`, `"Costeño"`); sin marca → `null` | `DECISIÓN PROPUESTA` #7 |
| D9 Sin publicaciones activas | Un grupo sin ninguna publicación activa | No aparece en ningún resultado | Crit. 6 |
| D10 Marcas disponibles (v3) | Búsqueda con varias marcas entre las coincidencias | `marcas` es una lista de textos con las marcas **de todas las coincidencias** (no solo de la página actual), sin repetir (sin distinguir mayúsculas ni tildes), sin nulas y en orden alfabético. Se calcula aplicando `q` y `categoria` pero **no** el filtro `marca`, así la lista no se acorta cuando el usuario elige una marca. Sin coincidencias: `[]` | Decisión 15 (v3) |

### E. Orden y paginación

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| E1 Orden | Varios grupos que coinciden | Primero los que **contienen** el término y después los que solo coinciden por similitud; dentro de cada bloque, mayor similitud primero; con empate, menor `precioMin`; con otro empate, menor `id` | ADR-0006; `DECISIÓN PROPUESTA` #8 |
| E2 Tamaño de página | Más de 20 grupos que coinciden | `productos` trae como máximo **20** (`RESULTADOS_POR_PAGINA`); `porPagina` = 20 | TDD HU-03 viñeta 4; TDD "Valores de configuración iniciales" |
| E3 Segunda página | `page=2` con 25 coincidencias | `productos` trae los 5 restantes y `pagina` = 2 | `DECISIÓN PROPUESTA` #2 |
| E4 Total | Cualquier búsqueda | `total` = número de coincidencias en todas las páginas (después de filtros) | `DECISIÓN PROPUESTA` #5 |
| E5 Página fuera de rango | `page=99` con 25 coincidencias | **200** con `productos` vacío, `total` = 25 y `pagina` = 99 | `DECISIÓN PROPUESTA` #2 |

### F. `GET /v1/categorias` (filtro de la web)

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| F1 Lista | `GET /v1/categorias` | **200** con una lista `[ { "id": "1", "nombre": "Lácteos" } ]` ordenada por `nombre` ascendente; `id` es texto | ADR-0007; `DECISIÓN PROPUESTA` #5 |
| F2 Solo las que se usan | Una categoría sin ningún grupo con publicaciones activas | No aparece | `DECISIÓN PROPUESTA` #9 |
| F3 Vacía | No hay categorías | **200** con `[]` | `DECISIÓN PROPUESTA` #9 |
| F4 Sin autenticación | Petición sin cabeceras de autorización | **200** | Crit. 1 |

### G. Disponibilidad, seguridad y contrato

| Caso | Situación | Salida esperada | Origen |
|---|---|---|---|
| G1 Base caída | La base no responde en `DB_CONNECT_TIMEOUT_MS` | **503** `{ "message": "Servicio no disponible." }` en las dos rutas; la petición nunca queda colgada | TDD "Disponibilidad"; patrón de `getHealth`; `DECISIÓN PROPUESTA` #10 |
| G2 Solo lectura | Revisión de la plantilla y del código | Las funciones usan la credencial `/comparador/${Entorno}/db/api` (usuario `comparador_api`) y solo ejecutan `SELECT` | ADR-0007; DEPLOY-01 B2 |
| G3 CORS | Cualquier respuesta | `Access-Control-Allow-Origin` = `CORS_ALLOWED_ORIGIN` | SPRINT0 DoD 12; patrón de salud |
| G4 Otro método | `POST /v1/productos` | **404** `{ "message": "Not Found" }` (igual que una ruta inexistente) | Patrón de `devServer.js` |
| G5 Contrato | Respuestas 200 y 400 de las dos rutas | Validan contra el esquema de `openapi.yaml` | TDD HU-03 viñeta 7; ADR-0007 |
| G6 Con los scrapers fallando | La actualización diaria falla por completo | La API sigue respondiendo con los últimos precios guardados | TDD "Disponibilidad"; PRD RNF |

### H. Configuración

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| H1 Umbral de búsqueda | Variable `UMBRAL_BUSQUEDA` | Número entre 0 y 1; valor inicial `0.3`; cambiar la variable cambia el resultado de B7 sin tocar código | ADR-0010; TDD "Valores de configuración iniciales" |
| H2 Resultados por página | Variable `RESULTADOS_POR_PAGINA` | Entero mayor que 0; valor inicial `20` | TDD "Valores de configuración iniciales" |
| H3 Falta o es inválida | Falta, está vacía o no es válida alguna de las dos | La API no arranca (`npm run dev:api`) y registra un log `error` que nombra la variable; en AWS la función falla al iniciar. **Una variable vacía cuenta como que falta** | Patrón de la decisión 28 de HU-01 y de U4 de HU-02 |
| H4 En AWS | Plantilla SAM | La función lee `UMBRAL_BUSQUEDA` desde `/comparador/${Entorno}/UMBRAL_BUSQUEDA` y `RESULTADOS_POR_PAGINA` desde `/comparador/${Entorno}/RESULTADOS_POR_PAGINA`, con `ssm:GetParameter` solo sobre esos dos y su credencial | ADR-0010; DEPLOY-01 B3 (v3.1); `DECISIÓN PROPUESTA` #11 |
| H5 Sin valores fijos | Revisión de `api/` y `shared/` | Ningún umbral, tamaño de página ni URL escrito en el código | PRD RNF; `CLAUDE.md` |

### I. Datos que esta HU agrega a la base y al guardado

HU-02 difirió `categoria` y `categoria_id` a esta HU (decisión 14 de HU-02). La agrupación debe
completar, al **crear** un grupo, su categoría y su marca para mostrar.

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| I1 Tabla `categoria` | Migración nueva | `categoria` (`id`, `nombre`, `nombre_normalizado` **único**) | TDD modelo de datos |
| I2 Columnas nuevas | Misma migración | `producto_grupo.categoria_id` (nula, clave foránea a `categoria (id)`, creada `NOT VALID` y validada) y `producto_grupo.marca_display` (texto, nula) | TDD modelo de datos; `DECISIÓN PROPUESTA` #7 |
| I3 Extensión | Misma migración | `CREATE EXTENSION IF NOT EXISTS unaccent` (`pg_trgm` ya existe por HU-02) | ADR-0006 |
| I4 Índices | Misma migración | Índice GIN de trigramas para la búsqueda por nombre, marca y categoría, creado `CONCURRENTLY` | ADR-0006; `CLAUDE.md` §9; ver "Avisos de contexto" (ADR-0006) |
| I5 Categoría al agrupar | Al **crear** un `producto_grupo`, la publicación que lo crea trae `categoria_origen` = `/Lácteos/Leches/Leche Evaporada/` | El grupo queda con `categoria_id` apuntando a la categoría de nombre `Lácteos` (**primer nivel** del camino); si no existe se crea con su `nombre_normalizado`; sin `categoria_origen`, `categoria_id` nulo | TDD modelo de datos; HU-01 (tabla de correspondencia de campos); `DECISIÓN PROPUESTA` #12 |
| I6 Marca al agrupar | Al crear un grupo, la publicación que lo crea trae `marca` = `"Gloria"` | `marca_display` = `"Gloria"`; sin marca, nulo | `DECISIÓN PROPUESTA` #7 |
| I7 Grupos existentes | Grupos creados por HU-02 con `categoria_id` y `marca_display` nulos | La migración los completa con los datos de la publicación **más antigua** del grupo (menor `id`); el resto de las columnas no cambia | `DECISIÓN PROPUESTA` #13 |
| I8 Sin efecto en HU-02 | Todas las pruebas de HU-02 | Siguen en verde; `nombre_display`, `grupo_id` y las claves de agrupación no cambian | Contrato HU-02 v4 |
| I9 No bloqueante | Revisión de la migración | Ninguna sentencia toma un bloqueo que impida leer o escribir `publicacion` o `producto_grupo` mientras corre; índices con `CONCURRENTLY`; `down` no borra `comercio`, `publicacion` ni `producto_grupo` | `CLAUDE.md` §9 |

### J. Web: página `/buscar` (criterios 1 a 8)

La página consume `GET /v1/productos` y `GET /v1/categorias` a través de `VITE_API_URL` y **reemplaza**
el maquetado estático del Sprint 0. Cargar `/buscar` es público (sin login).

| Caso | Situación | Salida esperada | Origen |
|---|---|---|---|
| J1 Estado inicial | Se abre `/buscar` sin parámetros | Campo de búsqueda vacío, botón `Buscar`, selectores `Marca` y `Categoría`, y el texto `Escribe un producto, marca o categoría para buscar.`; **no** se llama a `GET /v1/productos` | Crit. 8; SPRINT0 DoD 18; `DECISIÓN PROPUESTA` #14 |
| J2 Categorías | Al cargar | Se llama a `GET /v1/categorias` y el selector `Categoría` muestra `Todas` más las categorías devueltas | Crit. 4; ADR-0007 |
| J3 Búsqueda | Escribo `leche` y pulso `Buscar` (o Enter) | Se llama a `GET /v1/productos?q=leche`; mientras responde se muestra `Buscando…` | Crit. 2 |
| J4 Aviso | Término vacío o de 1 carácter y pulso `Buscar` | **No** se llama a `GET /v1/productos` y se muestra `Escribe al menos 2 caracteres para buscar.` | Crit. 8 |
| J5 Resultados | La API devuelve 12 productos | `12 productos encontrados para «leche»`; una tarjeta por producto con nombre, marca (si hay), tamaño (si hay), `Desde S/ <número con 2 decimales>` y `Disponible en <N> comercios` (`Disponible en 1 comercio` si N = 1) | Crit. 6; SPRINT0 DoD 19 |
| J6 Un resultado | La API devuelve 1 producto | `1 producto encontrado para «leche»` | `DECISIÓN PROPUESTA` #14 |
| J7 Sin resultados | `productos` vacío | `No encontramos productos para «zzzzz». Prueba con otro nombre, marca o categoría.` y ninguna tarjeta | Crit. 7 |
| J8 Filtros | Elijo una categoría o una marca | Se vuelve a llamar a `GET /v1/productos` con `categoria=` o `marca=` y el término actual, desde la página 1 | Crit. 3 y 4 |
| J9 Marcas del selector | Hay resultados | `Marca` muestra `Todas` más las marcas de `marcas` de la respuesta (todas las coincidencias, no solo la página actual); al elegir una marca la lista no cambia | Decisión 15 (v3) |
| J10 Paginación | `total` mayor que `porPagina` | Botones `Anterior` y `Siguiente` y el texto `Página <n> de <total de páginas>`; `Anterior` deshabilitado en la primera y `Siguiente` en la última | TDD HU-03 viñeta 4; `DECISIÓN PROPUESTA` #14 |
| J11 Error | La API responde 5xx o no se puede conectar | `No pudimos cargar los resultados. Inténtalo de nuevo.` sin romper la página | TDD "Disponibilidad"; ADR-0008; `DECISIÓN PROPUESTA` #14 |
| J12 URL | Una búsqueda hecha | La URL pasa a `/buscar?q=<término>&marca=&categoria=&page=` (solo los parámetros con valor) y abrir esa URL repite la búsqueda | `DECISIÓN PROPUESTA` #14 |
| J13 Botón de comparar | Cada tarjeta | Sigue mostrando `Comparar precios`, **sin acción** hasta HU-04 | SPRINT0 DoD 19; HU-04 |
| J14 Moneda | Cualquier precio | `S/` y dos decimales; sin filtro de país ni de distancia | PRD RN-1; PRD punto abierto 1 |

### K. Plantilla y despliegue

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| K1 Rutas | `infra/template.yaml` | Las rutas `GET /v1/productos` y `GET /v1/categorias` están en la misma HTTP API que `/v1/health` | ADR-0007; ADR-0009 |
| K2 Credencial | Revisión | Las funciones reciben `DB_CREDENTIALS_PARAMETER` = `/comparador/${Entorno}/db/api` y **no** pueden leer las credenciales del scraper | DEPLOY-01 B2 y B3 (v3.1) |
| K3 Concurrencia | Revisión | Parámetro `ProductosReservedConcurrency` (valor inicial 10; `0` = sin reserva) aplicado a `ReservedConcurrentExecutions` de la función | DEPLOY-01 C2 y C3; `DECISIÓN PROPUESTA` #11 |
| K4 Válida | `sam validate --lint --template-file infra/template.yaml` | Código 0 | ADR-0009 |
| K5 Servidor local | `npm run dev:api` | Sirve las tres rutas (`/v1/health`, `/v1/productos` y `/v1/categorias`) | `api/src/devServer.js` |

## Nombres que no se negocian

| Tipo | Valor exacto |
|---|---|
| Rutas | `GET /v1/productos`, `GET /v1/categorias` |
| Parámetros de consulta | `q`, `marca`, `categoria`, `page` |
| Campos de cada producto | `id`, `nombre`, `marca`, `tamano`, `precioMin`, `cantidadComercios` (`tamano` sin ñ; `DECISIÓN PROPUESTA` #5) |
| Campos de la respuesta de búsqueda | `productos`, `marcas`, `total`, `pagina`, `porPagina` |
| Campos de cada categoría | `id`, `nombre` |
| Cuerpo de error | `{ "message": "<texto>" }` |
| Mensajes de la API | `El término de búsqueda debe tener entre 2 y 100 caracteres.`, `El parámetro page debe ser un entero mayor o igual que 1.`, `Servicio no disponible.` |
| Variables | `UMBRAL_BUSQUEDA` (inicial `0.3`), `RESULTADOS_POR_PAGINA` (inicial `20`) |
| Parámetros de Parameter Store | `/comparador/{entorno}/UMBRAL_BUSQUEDA`, `/comparador/{entorno}/RESULTADOS_POR_PAGINA` |
| Parámetro de la plantilla | `ProductosReservedConcurrency` |
| Tabla | `categoria` (`id`, `nombre`, `nombre_normalizado` único) |
| Columnas nuevas | `producto_grupo.categoria_id`, `producto_grupo.marca_display` |
| Extensión | `unaccent` |
| Ruta de la web | `/buscar` (con `?q=`, `marca=`, `categoria=`, `page=`) |
| Textos de la web | `Buscar`, `Marca`, `Categoría`, `Todas`, `Buscando…`, `Anterior`, `Siguiente`, `Comparar precios`, `Escribe un producto, marca o categoría para buscar.`, `Escribe al menos 2 caracteres para buscar.`, `<N> productos encontrados para «<término>»`, `1 producto encontrado para «<término>»`, `No encontramos productos para «<término>». Prueba con otro nombre, marca o categoría.`, `No pudimos cargar los resultados. Inténtalo de nuevo.`, `Desde S/ <número con 2 decimales>`, `Disponible en <N> comercios`, `Disponible en 1 comercio`, `Página <n> de <total>` |

## Rutas de cada rol

| Rol | Rutas | Origen |
|---|---|---|
| TESTER | `tests/**` (incluidos los datos de prueba en `tests/fixtures/**`), `jest.config.js`, `informes/TESTER-*.md` | `CLAUDE.md` § Propiedad de rutas |
| DEV | `api/**`, `shared/**`, `scraper/**` (solo el cambio de I5 e I6), `web/**`, `db/**`, `infra/**`, `package.json`, `package-lock.json`, `.env.example`, configuración de lint, `informes/DEV-*.md` | `CLAUDE.md` § Propiedad de rutas |
| LEAD / humano | `contratos/**`, `openapi.yaml` | `CLAUDE.md` § Propiedad de rutas |

## Avisos de contexto

- **Reemplaza el Sprint 0, DoD 18, 19 y 20.** El maquetado estático de `/buscar` (valor inicial
  `leche`, texto `12 productos encontrados para «leche»`, datos de ejemplo y "no hace ninguna petición
  a `/v1/productos`") deja de ser cierto. Las pruebas de la web que lo verifican (en `tests/**`) las
  reemplaza el TESTER por las de J. Es un cambio al `SPRINT0.md`, ruta solo de LEAD/humano.
- **Cambia HU-02** (código del scraper): al crear un grupo completa `categoria_id` y `marca_display`
  (I5 e I6). No cambia nada de lo que HU-02 ya fija (I8).
- **ADR-0006** dice que la búsqueda "reutiliza el índice GIN de la agrupación", pero ese índice es
  sobre `resto_normalizado` (HU-02), no sobre el nombre completo: hace falta uno nuevo (I4). Conviene
  actualizar el ADR (ruta de LEAD/humano).
- **ADR-0007** nombra el campo `tamaño` y una respuesta "lista"; el contrato usa `tamano` y un objeto con
  paginación (`DECISIÓN PROPUESTA` #5). Conviene actualizar el ADR.
- **Migración de base de datos:** crea una tabla, dos columnas, una clave foránea, una extensión y un
  índice. `CLAUDE.md` exige confirmación humana antes de ejecutarla. `unaccent` puede requerir un usuario
  con más permisos que `comparador_app`.
- **Datos reales:** las categorías de las tres webs (VTEX) difieren: Wong "Abarrotes/Chocolatería", Plaza
  Vea "Lácteos/Leches". El mismo producto puede tener otro primer nivel en cada comercio; el contrato
  usa el de la publicación que crea el grupo (pregunta 1).
- **Calidad con datos reales y rendimiento (p95 < 1 s):** quedan `NO VERIFICADO`; las pruebas usan datos
  de prueba y una base pequeña.
- **Ruido conocido (HU-01, decisión 20):** la búsqueda "leche" trae productos que no son leche
  (chocolatería, repostería). La categoría y la marca ayudan a filtrarlos; el contrato no los oculta.
- **`DEUDA.md` y `PATRONES.md`:** no existen en el proyecto.

## Decisiones propuestas (no venían en la tarea)

| # | Decisión | Por qué hace falta | Estado |
|---|---|---|---|
| 1 | El término se recorta; entre 2 y 100 caracteres; `%`, `_` y `'` se buscan literalmente | La HU fija "2 o más"; no dice el máximo ni el tratamiento de comodines | Aprobada (humano, 2026-12-08) |
| 2 | `page` empieza en 1, entero ≥ 1; sin `page` = 1; inválida = 400; fuera de rango = 200 vacío | El TDD habla de página de 20 sin definir `page` | Aprobada (humano, 2026-12-08) |
| 3 | Regla de coincidencia: el término normalizado está contenido en el nombre, la marca o la categoría, o la similitud de trigramas con el nombre es ≥ `UMBRAL_BUSQUEDA` | ADR-0006 dice "contiene o se parece", sin la regla exacta; la categoría como parte del término sale del PRD ("por nombre, marca o categoría") | Aprobada (humano, 2026-12-08) |
| 4 | El término es obligatorio aunque haya filtros; no se navega por categoría sin término | El criterio 8 pide no ejecutar la búsqueda sin término | Aprobada (humano, 2026-12-08) |
| 5 | Forma de la respuesta: objeto `{ productos, total, pagina, porPagina }`; `id` en texto; `tamano` sin ñ y como texto formateado (D7); `precioMin` número; categorías `{ id, nombre }` con `id` en texto | ADR-0007 dice "lista"; SPRINT0 DoD 18 pide un total ("12 productos encontrados") y ADR-0007 llama al campo `tamaño`; los `bigint` de PostgreSQL llegan como texto | Aprobada (humano, 2026-12-08) |
| 6 | Los comercios inactivos no cuentan ni aportan precio | El PRD y el TDD no lo dicen | Aprobada (humano, 2026-12-08) |
| 7 | `producto_grupo.marca_display` (texto) con la marca como la escribe el comercio | El grupo solo guarda `marca_normalizada` (sin tildes ni mayúsculas): `costeno` no es una marca para mostrar | Aprobada (humano, 2026-12-08) |
| 8 | Orden: los que contienen el término primero; luego mayor similitud, menor `precioMin`, menor `id` | ADR-0006 pide "ordenada por similitud", sin desempates | Aprobada (humano, 2026-12-08) |
| 9 | `GET /v1/categorias` devuelve solo las categorías con al menos un grupo con publicaciones activas, ordenadas por nombre | ADR-0007 no lo dice | Aprobada (humano, 2026-12-08) |
| 10 | Errores 400 y 503 con cuerpo `{ "message": ... }` y los textos de "Nombres que no se negocian" | ADR-0007 no define errores | Aprobada (humano, 2026-12-08) |
| 11 | Una función `ProductosFunction` atiende las dos rutas nuevas; `UMBRAL_BUSQUEDA` y `RESULTADOS_POR_PAGINA` en Parameter Store; concurrencia reservada con valor inicial 10 | El presupuesto de conexiones de DEPLOY-PLAN suma 14 y cada función con base usa 1 por instancia | Aprobada (humano, 2026-12-08) |
| 12 | La categoría de un grupo es el **primer nivel** de `categoria_origen` de la publicación que lo **crea** | TDD: "categoria_id" sin regla de origen; VTEX da un camino con varios niveles | Aprobada (humano, 2026-12-08) |
| 13 | La migración completa `categoria_id` y `marca_display` de los grupos existentes con su publicación más antigua | Hay grupos creados por HU-02 sin esos datos | Aprobada (humano, 2026-12-08) |
| 14 | Textos, estados y URL de la web (J1, J6, J10, J11, J12) | La HU no fija estos mensajes | Aprobada (humano, 2026-12-08) |
| 16 | **(v3.1) Aclaraciones del DEV y del TESTER, sin cambio de comportamiento:** (a) un término de solo signos responde 200 con lista vacía (B9); (b) `page=` vacío es 400, y `marca=` o `categoria=` vacíos o en blanco no filtran; (c) la similitud es `similarity(nombre normalizado, término normalizado)` de `pg_trgm` con `>=` `UMBRAL_BUSQUEDA`; (d) si la marca de un grupo se infirió del diccionario de HU-02, `marca_display` es nulo y la API devuelve `marca: null` (el grupo sí responde a la búsqueda y al filtro por marca, y no sale en `marcas`); (e) las categorías se ordenan por `nombre_normalizado` y luego `id`; (f) en la web, `Buscar` con otro término reinicia la marca y conserva la categoría, y `Anterior`/`Siguiente` conservan término y filtros | Preguntas del TESTER y decisiones de implementación del DEV (`TESTER-HU-03.md`, `DEV-HU-03.md`) | Aprobada (humano, 2026-12-08) |
| 15 | **(v3)** La respuesta de búsqueda trae `marcas`: las marcas de todas las coincidencias (sin aplicar el filtro `marca`), sin endpoint nuevo. Reemplaza la propuesta de v1 (marcas de la página cargada) | Con 20 resultados por página, el selector solo vería las marcas de la página actual | Aprobada (humano, 2026-12-08) |

## Fuera del contrato (decide el DEV)

- La consulta SQL exacta, los nombres de índices y las funciones de similitud (por ejemplo
  `word_similarity` o `similarity`), mientras se cumpla la regla de B y el orden de E.
- La estructura de módulos de la API y de la web, los componentes de React y el estilo visual.
- Cómo se normaliza el texto en SQL o en Node, mientras coincida con la normalización de B.
- Cómo se leen los parámetros de Parameter Store (caché por contenedor), respetando ADR-0010.

## Preguntas abiertas para el humano

Ninguna para construir: el humano aprobó el contrato completo el 2026-12-08, con la decisión 15 cambiada
a una lista `marcas` en la respuesta. Quedan **fuera de este contrato**, sin bloquear a TESTER ni DEV:

- Actualizar el ADR-0007 (campo `tamano`, objeto con paginación y `marcas`), el ADR-0006 (índice propio
  de la búsqueda) y el `SPRINT0.md` (DoD 18–20 reemplazados) **al cerrar HU-03**.
- Reflejar en Jira KAN-3 el término obligatorio y los textos de la web.
- Las categorías de las tres webs usan árboles distintos: puede que el filtro de categoría deje fuera un
  mismo producto de otro comercio (decisión 12).

## Changelog

| Versión | Fecha | Cambio | Motivo | Aprobado por |
|---|---|---|---|---|
| v1 | 2026-12-08 | Versión inicial | Inicio de HU-03 (KAN-3) | — |
| v2 | 2026-12-08 | Decisiones 3, 4 y 12 aprobadas (categoría = primer nivel de la publicación que crea el grupo; el término coincide con la categoría y es obligatorio); preguntas 1 a 3 resueltas | Respuestas del humano a la v1 | Humano (decisiones 3, 4 y 12); el resto en revisión |
| v3 | 2026-12-08 | Aprobado. Decisión 15 cambiada: la respuesta de búsqueda trae `marcas` (caso D10, J9, nombres); decisiones 1, 2 y 5 a 14 aprobadas tal como estaban | Revisión del humano | Humano |
| v3.1 | 2026-12-08 | Aclaraciones del DEV y del TESTER (decisión 16): B9 con solo signos, `page=` y filtros vacíos, similitud `>=`, marca inferida nula, orden de categorías y comportamiento de la web | Entregas del DEV y del TESTER; veredicto de HU-03 | Humano |
