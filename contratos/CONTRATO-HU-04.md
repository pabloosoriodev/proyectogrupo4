# CONTRATO — HU-04 Comparar precios de un producto entre comercios

**Tipo:** Feature
**Versión:** v1
**Estado:** Pendiente de aprobación
**Origen:** [`hus/HU-04-comparar-precios.md`](../hus/HU-04-comparar-precios.md)
(PRD v1.2, CAMBIO-01) · Jira [KAN-4](https://grupo4aifirst.atlassian.net/browse/KAN-4)

> Las líneas marcadas `DECISIÓN PROPUESTA` no vienen de la HU, del PRD, del TDD ni de un ADR.
> Hasta que el humano las apruebe no son vinculantes: el TESTER y el DEV **no se invocan** con este
> contrato mientras haya preguntas abiertas (ver "Preguntas abiertas para el humano").

---

## Paquete de contexto

| Fuente | Por qué entra |
|---|---|
| HU-04, criterios 1–7 | Historia y criterios de aceptación (la HU no trae escenarios Gherkin) |
| PRD v1.2: RN-1, RN-3, RN-4, RN-7, Supuestos 2 y 3 | Soles; nombres de comercios; precio regular y de oferta; precio para comparar; un precio con más de 24 h se muestra igual pero marcado; un solo precio por comercio |
| PRD v1.2: "Requisitos no funcionales" | Web pública; disponibilidad; configuración por variables |
| TECH-DESIGN: "Modelo de datos", "Valores derivados" y "Comparación de precios (HU-04)" | `publicacion`, `precioComparacion`, `actualizadoHoy`; criterios técnicos |
| ADR-0007 | `GET /v1/productos/{id}/precios` ordenado por precio para comparar; contrato `openapi.yaml` escrito primero |
| ADR-0008 | SPA React + Vite; los enlaces directos a un producto necesitan que CloudFront redirija rutas desconocidas a `index.html` |
| ADR-0010 | Los valores de negocio van en configuración, no en el código |
| `openapi.yaml` 0.2.0 | Define `Producto`, `Error` y las rutas de HU-03; HU-04 agrega la ruta de precios |
| `CONTRATO-HU-01.md` v6 | Tablas `comercio` y `publicacion`, `precio_regular`, `precio_oferta`, `fecha_captura`, `url` |
| `CONTRATO-HU-02.md` v4 (decisión 13, criterio 6) | **La selección del menor precio por comercio se contrata y se prueba aquí**; HU-02 solo deja los datos |
| `CONTRATO-HU-03.md` v3.1 | `id` del producto en texto; comercios inactivos no cuentan (D5); formato de errores `{ "message": ... }`; web `/buscar`; el botón `Comparar precios` queda "sin acción hasta HU-04" (J13) |
| `CONTRATO-DEPLOY-01.md` v3.2 (B2, B3, C2) | Credencial de solo lectura `/comparador/${Entorno}/db/api` y concurrencia reservada |
| `api/src/handlers/catalogo.js` y `web/src/pages/SearchPage.jsx` | Patrón de la función que atiende las rutas del catálogo y de la web |
| `CLAUDE.md` | Rutas de cada rol; sin valores fijos; migraciones no bloqueantes y con confirmación |

No entran: ADR-0004, ADR-0005 y ADR-0006 (la agrupación y la búsqueda ya existen; aquí solo se **lee**) y ADR-0011
(no hay escritura asíncrona).

## Interfaz observable

1. **`GET /v1/productos/{id}/precios`** (público, sin autenticación): los precios de un producto por comercio.
2. **La página `/productos/<id>` de la web**, a la que se llega desde el botón `Comparar precios` de cada tarjeta
   de `/buscar` y también escribiendo el enlace.
3. **Las tablas `producto_grupo`, `publicacion` y `comercio`** de PostgreSQL, que el TESTER prepara con datos de
   prueba (por `INSERT`) para verificar la API.
4. **`openapi.yaml`** (v0.3.0): lo escribe el LEAD al aprobarse este contrato (ADR-0007).
5. **`infra/template.yaml`**, verificada por revisión y `sam validate` (sin despliegue).

## Comportamiento

### A. Validación y búsqueda del producto

**Entrada:** `GET /v1/productos/<id>/precios`

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| A1 Producto inexistente | `GET /v1/productos/999999/precios` (ningún grupo con ese `id`) | **404** `{ "message": "Producto no encontrado." }` | TDD HU-04 viñeta 6 |
| A2 `id` que no es un número | `GET /v1/productos/abc/precios` y `/v1/productos/1.5/precios` | **404** con el mismo cuerpo que A1 | `DECISIÓN PROPUESTA` #2 |
| A3 Producto sin precios activos | Un grupo cuyas publicaciones son todas de comercios inactivos, o sin publicaciones | **404** con el mismo cuerpo que A1 | HU-03 D5 y D9; `DECISIÓN PROPUESTA` #2 |
| A4 Sin autenticación | Petición sin cabeceras de autorización | **200** (para un producto con precios) | Crit. de acceso público (HU-03 crit. 1); ADR-0007 |
| A5 Otro método | `POST /v1/productos/130/precios` | **404** `{ "message": "Not Found" }` (igual que una ruta inexistente) | Patrón de `devServer.js` |

### B. Qué devuelve (criterios 1, 2, 4 y 5)

Respuesta de A4: `200 application/json`.

```json
{
  "producto": { "id": "130", "nombre": "Leche Gloria Entera Lata 400 g", "marca": "Gloria", "tamano": "400 g" },
  "precios": [
    { "comercio": "Plaza Vea", "precioRegular": 5.9, "precioOferta": 4.9, "precioComparacion": 4.9,
      "url": "https://www.plazavea.com.pe/leche-gloria/p", "fechaCaptura": "2026-12-09T11:05:00.000Z",
      "actualizadoHoy": true },
    { "comercio": "Wong", "precioRegular": 5.5, "precioOferta": null, "precioComparacion": 5.5,
      "url": "https://www.wong.pe/leche-gloria/p", "fechaCaptura": "2026-12-08T09:00:00.000Z",
      "actualizadoHoy": false }
  ]
}
```

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| B1 Un elemento por comercio | Un grupo con publicaciones de Wong, Plaza Vea y Metro | `precios` trae **3** elementos, uno por comercio, y `comercio` es el **nombre** del comercio (`Wong`, `Plaza Vea`, `Metro`) | Crit. 1; TDD HU-04 viñeta 1; PRD RN-3; ADR-0007 |
| B2 Campos | Cualquier elemento de `precios` | Exactamente `comercio`, `precioRegular`, `precioOferta`, `precioComparacion`, `url`, `fechaCaptura` y `actualizadoHoy`. Los precios son **números** en soles; `precioOferta` es `null` si no hay oferta | Crit. 1; ADR-0007; PRD RN-1 y RN-4; `DECISIÓN PROPUESTA` #1 |
| B3 Precio para comparar | Publicación con `precio_regular` 5.90 y `precio_oferta` 4.90; otra con `precio_regular` 5.50 y sin oferta | `precioComparacion` = 4.9 y 5.5: la oferta si existe, si no el regular | PRD RN-7; TDD "Valores derivados" |
| B4 Orden | Tres comercios con precios para comparar 5.50, 4.90 y 6.20 | `precios` ordenado del más bajo al más alto por `precioComparacion`: 4.9, 5.5, 6.2 | Crit. 2; TDD HU-04 viñeta 1; ADR-0007 |
| B5 Empate en el orden | Dos comercios con el mismo `precioComparacion` | Se ordenan por `comercio` ascendente (sin distinguir mayúsculas ni tildes) | `DECISIÓN PROPUESTA` #3 |
| B6 Fecha | `fecha_captura` de una publicación | `fechaCaptura` es la fecha y hora en **UTC, en formato ISO 8601** (por ejemplo `2026-12-08T09:00:00.000Z`) | Crit. 4; TDD HU-04 viñeta 1; `DECISIÓN PROPUESTA` #4 |
| B7 No actualizado hoy | Una publicación con `fecha_captura` de hace más de 24 horas | `actualizadoHoy` = `false`; con 24 horas o menos, `true`. El precio se muestra igual | Crit. 5; PRD Supuesto 2; TDD "Valores derivados"; `DECISIÓN PROPUESTA` #5 |
| B8 Enlace | `url` de la publicación | `url` es el enlace a la página del producto en la web del comercio, tal como se guardó | Crit. 6; TDD HU-04 viñeta 1 |
| B9 Datos del producto | Cualquier producto | `producto` trae `id` (texto), `nombre`, `marca` y `tamano` con las mismas reglas que HU-03 (D1, D7, D8); `marca` y `tamano` pueden ser `null` | HU-03 D1, D7 y D8; `DECISIÓN PROPUESTA` #1 |
| B10 Comercios inactivos | Una publicación de un comercio con `activo` = false | No aparece en `precios` | HU-03 D5; `DECISIÓN PROPUESTA` #6 |

### C. Un precio por comercio (criterio 6 de HU-02, entregado aquí)

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| C1 Dos publicaciones del mismo comercio | Wong tiene dos publicaciones del mismo grupo: una con precio para comparar 6.00 y otra con 5.00 | `precios` trae **un** elemento de Wong, con el de **5.00** | HU-02 crit. 6 y decisión 13; PRD Supuesto 3 y RN-7 |
| C2 Oferta contra regular | Wong tiene una con `precio_regular` 7.00 y `precio_oferta` 5.50, y otra con `precio_regular` 6.00 sin oferta | Gana la de `precioComparacion` 5.5 (la oferta de la primera) | RN-7 |
| C3 Empate entre publicaciones del mismo comercio | Las dos publicaciones de Wong tienen el mismo `precioComparacion` | Se muestra la de `fecha_captura` más reciente; con la misma fecha, la de menor `id` | `DECISIÓN PROPUESTA` #7 |
| C4 Las dos filas siguen | Las del caso C1 | Las dos filas de `publicacion` siguen guardadas y sin cambios (la API no escribe) | HU-02 P1 |

### D. Disponibilidad, seguridad y contrato

| Caso | Situación | Salida esperada | Origen |
|---|---|---|---|
| D1 Base caída | La base no responde en `DB_CONNECT_TIMEOUT_MS` | **503** `{ "message": "Servicio no disponible." }`; la petición nunca queda colgada | TDD "Disponibilidad"; HU-03 G1 |
| D2 Solo lectura | Revisión de la plantilla y del código | La función usa la credencial `/comparador/${Entorno}/db/api` (usuario `comparador_api`) y solo ejecuta `SELECT` | ADR-0007; DEPLOY-01 B2 |
| D3 CORS | Cualquier respuesta | `Access-Control-Allow-Origin` = `CORS_ALLOWED_ORIGIN` | HU-03 G3 |
| D4 Contrato | Respuestas 200, 404 y 503 | Validan contra el esquema de `openapi.yaml` | TDD HU-04; ADR-0007 |
| D5 Con los scrapers fallando | La actualización diaria falla por completo | La API sigue respondiendo con los últimos precios guardados y su fecha original | TDD "Disponibilidad"; PRD RNF |

### E. Configuración

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| E1 Horas de vigencia | Variable `HORAS_PRECIO_VIGENTE` | Entero mayor que 0; valor inicial `24`; con otro valor cambia el resultado de B7 sin tocar código | PRD Supuesto 2; PRD RNF "Configuración"; `DECISIÓN PROPUESTA` #5 |
| E2 Falta o es inválida | Falta, está vacía, no es un entero o es menor que 1 | La API no arranca (`npm run dev:api`) y registra un log `error` que nombra la variable; en AWS la función falla al iniciar. **Una variable vacía cuenta como que falta** | Patrón de HU-03 H3 |
| E3 En AWS | Plantilla SAM | La función lee `HORAS_PRECIO_VIGENTE` desde `/comparador/${Entorno}/HORAS_PRECIO_VIGENTE` con `ssm:GetParameter` solo sobre ese parámetro y los suyos | ADR-0010; DEPLOY-01 B3 (v3.1) |
| E4 Sin valores fijos | Revisión de `api/`, `shared/` y `web/` | Ninguna cantidad de horas ni URL escrita en el código | PRD RNF; `CLAUDE.md` |

### F. Datos

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| F1 Índice | Migración nueva | Índice sobre `publicacion (grupo_id)` creado con `CONCURRENTLY` | `CLAUDE.md` §9; `DECISIÓN PROPUESTA` #8 |
| F2 No bloqueante | Revisión de la migración | Ninguna sentencia bloquea la lectura ni la escritura de `publicacion`; `down` quita solo el índice | `CLAUDE.md` §9 |
| F3 Sin cambios en HU-01 a HU-03 | Todas las pruebas existentes | Siguen en verde | Contratos anteriores |

### G. Web: página `/productos/<id>` (criterios 1 a 7)

La página consume `GET /v1/productos/{id}/precios` a través de `VITE_API_URL`. Es pública (sin login).

| Caso | Situación | Salida esperada | Origen |
|---|---|---|---|
| G1 Llegar | En `/buscar`, el botón `Comparar precios` de una tarjeta | Es un **enlace** a `/productos/<id>` (hasta HU-03 no tenía acción) | Crit. 1; HU-03 J13; `DECISIÓN PROPUESTA` #9 |
| G2 Cargando | Mientras responde la API | `Cargando precios…` | `DECISIÓN PROPUESTA` #10 |
| G3 Encabezado | Respuesta 200 | El nombre del producto como título y debajo su marca y tamaño (si existen), más un enlace `Volver a la búsqueda` a `/buscar` | Crit. 1; `DECISIÓN PROPUESTA` #10 |
| G4 Una fila por comercio | `precios` con 3 elementos | Una fila por comercio, en el orden de la API, con el nombre del comercio y su precio | Crit. 1 y 2 |
| G5 Precio con oferta | `precioOferta` no nulo | Se ve `S/ 4.90` y, al lado, `S/ 5.90` **tachado** (elemento `<del>`) | Crit. 1; PRD RN-7 |
| G6 Precio sin oferta | `precioOferta` nulo | Se ve solo `S/ 5.50`, sin tachado | Crit. 1 |
| G7 Más barato destacado | Dos o más comercios | La fila con el `precioComparacion` más bajo lleva la insignia `Más barato` y la clase `precio--mas-barato`; si dos comercios empatan en el más bajo, **los dos** se destacan | Crit. 3; `DECISIÓN PROPUESTA` #11 |
| G8 Fecha | Cada fila | `Precio del 08/12/2026 04:05` (día/mes/año y hora en la hora del Perú, `America/Lima`) | Crit. 4; `DECISIÓN PROPUESTA` #4 |
| G9 No actualizado hoy | `actualizadoHoy` = false | La fila muestra la marca `No actualizado hoy`; las que son `true` no la muestran | Crit. 5 |
| G10 Enlace al comercio | Cada fila | Enlace `Ver en <comercio>` a la `url`, que abre en una pestaña nueva (`target="_blank"` y `rel="noopener noreferrer"`). Si la `url` no empieza por `http://` ni `https://`, no se muestra el enlace | Crit. 6; `DECISIÓN PROPUESTA` #12 |
| G11 Un solo comercio | `precios` con 1 elemento | Se ve su precio, sin insignia `Más barato`, y el aviso `Este producto solo está en un comercio: no hay otros comercios para comparar.` | Crit. 7; TDD HU-04 viñeta 5 |
| G12 No encontrado | La API responde 404 | `No encontramos este producto.` y el enlace `Volver a la búsqueda` | TDD HU-04 viñeta 6; `DECISIÓN PROPUESTA` #10 |
| G13 Error | La API responde 5xx o no hay conexión | `No pudimos cargar los precios. Inténtalo de nuevo.` sin romper la página | TDD "Disponibilidad"; ADR-0008; `DECISIÓN PROPUESTA` #10 |
| G14 Enlace directo | Se abre `/productos/130` escribiendo la URL | La página carga y consulta la API (CloudFront redirige a `index.html`) | ADR-0008 |
| G15 Moneda | Cualquier precio | `S/` y dos decimales | PRD RN-1 |
| G16 Una sola petición | Cargar la página | Una sola llamada a `GET /v1/productos/{id}/precios`; **ninguna** a `/v1/productos` ni a `/v1/categorias` | `DECISIÓN PROPUESTA` #10 |

### H. Plantilla y despliegue

| Caso | Entrada | Salida esperada | Origen |
|---|---|---|---|
| H1 Ruta | `infra/template.yaml` | La ruta `GET /v1/productos/{id}/precios` está en la misma HTTP API, atendida por la función del catálogo (`ProductosFunction`) | ADR-0007; HU-03 K1; `DECISIÓN PROPUESTA` #13 |
| H2 Credencial y permisos | Revisión | La función sigue usando `/comparador/${Entorno}/db/api`; el parámetro nuevo se agrega a sus permisos, sin dar acceso a las credenciales del scraper | DEPLOY-01 B2 y B3 (v3.1) |
| H3 Válida | `sam validate --lint --template-file infra/template.yaml` | Código 0 | ADR-0009 |
| H4 Servidor local | `npm run dev:api` | Sirve las cuatro rutas del catálogo (`/v1/health`, `/v1/productos`, `/v1/categorias` y `/v1/productos/{id}/precios`), incluida la ruta con parámetro | `api/src/devServer.js` |

## Nombres que no se negocian

| Tipo | Valor exacto |
|---|---|
| Ruta de la API | `GET /v1/productos/{id}/precios` (`id` es el del grupo, en texto) |
| Campos de la respuesta | `producto` (`id`, `nombre`, `marca`, `tamano`) y `precios` |
| Campos de cada precio | `comercio`, `precioRegular`, `precioOferta`, `precioComparacion`, `url`, `fechaCaptura`, `actualizadoHoy` |
| Mensajes de la API | `Producto no encontrado.`, `Servicio no disponible.`, `Not Found` |
| Variable | `HORAS_PRECIO_VIGENTE` (inicial `24`) |
| Parámetro de Parameter Store | `/comparador/{entorno}/HORAS_PRECIO_VIGENTE` |
| Índice | sobre `publicacion (grupo_id)` |
| Ruta de la web | `/productos/<id>` |
| Textos de la web | `Comparar precios`, `Cargando precios…`, `Volver a la búsqueda`, `Más barato`, `No actualizado hoy`, `Precio del <dd/mm/aaaa> <hh:mm>`, `Ver en <comercio>`, `Este producto solo está en un comercio: no hay otros comercios para comparar.`, `No encontramos este producto.`, `No pudimos cargar los precios. Inténtalo de nuevo.`, `S/ <número con 2 decimales>` |
| Clase CSS de la fila destacada | `precio--mas-barato` |

## Rutas de cada rol

| Rol | Rutas | Origen |
|---|---|---|
| TESTER | `tests/**` (incluidos los datos de prueba en `tests/fixtures/**`), `jest.config.js`, `informes/TESTER-*.md` | `CLAUDE.md` § Propiedad de rutas |
| DEV | `api/**`, `shared/**`, `web/**`, `db/**`, `infra/**`, `package.json`, `package-lock.json`, `.env.example`, configuración de lint, `informes/DEV-*.md` | `CLAUDE.md` § Propiedad de rutas |
| LEAD / humano | `contratos/**`, `openapi.yaml` | `CLAUDE.md` § Propiedad de rutas |

## Avisos de contexto

- **Cambia HU-03 (J13):** el botón `Comparar precios` de las tarjetas deja de ser "sin acción" y pasa a ser un enlace. La
  prueba del TESTER que verifica "sin acción" la reemplaza la de G1.
- **Cumple lo diferido por HU-02:** la selección del menor precio por comercio (criterio 6 de HU-02) se entrega aquí (sección C).
- **El TDD y ADR-0007 difieren en los campos:** el TDD de HU-04 dice `precio`; el ADR-0007 (modificado por CAMBIO-01) dice
  `precioRegular` y `precioOferta`, que es lo que pide la HU (oferta y regular tachado). Este contrato sigue el ADR y agrega
  `precioComparacion`; conviene actualizar el TDD y el ADR-0007 al cerrar HU-04.
- **Datos reales:** `fechaCaptura` viene de la última actualización de cada comercio; si un comercio falla, su precio conserva la
  fecha original y se marca `No actualizado hoy` pasadas las horas configuradas.
- **Calidad con datos reales y rendimiento (p95 < 1 s):** quedan `NO VERIFICADO`; las pruebas usan datos de prueba.
- **TLS a RDS:** sigue sin resolverse (entrega 3 de DEPLOY-01) y también afecta a esta función.
- **`DEUDA.md` y `PATRONES.md`:** no existen en el proyecto.

## Decisiones propuestas (no venían en la tarea)

| # | Decisión | Por qué hace falta | Estado |
|---|---|---|---|
| 1 | La respuesta es un objeto `{ producto, precios }` (no una lista) y cada precio trae `precioComparacion`; `comercio` es el nombre del comercio | ADR-0007 dice "lista" y no incluye los datos del producto, que la página necesita para el título y el aviso de un solo comercio; el TDD llama `precio` a lo que el ADR separa en regular y oferta | Pendiente |
| 2 | `404` con `{ "message": "Producto no encontrado." }` para un `id` inexistente, un `id` que no es un número y un producto sin precios activos | El TDD solo pide 404 para un `id` inexistente | Pendiente |
| 3 | Empate en el orden: por `comercio` ascendente | ADR-0007 pide ordenar por precio y no dice los desempates | Pendiente |
| 4 | `fechaCaptura` en UTC con formato ISO 8601; la web la muestra como `dd/mm/aaaa hh:mm` en `America/Lima` | El PRD dice "la fecha en que se obtuvo" sin formato; la hora oficial del sistema es la del Perú (RN-5) | Pendiente |
| 5 | `actualizadoHoy` = `false` cuando la antigüedad es **mayor** que `HORAS_PRECIO_VIGENTE` (24); la variable se configura en Parameter Store | El PRD fija 24 horas, y `CLAUDE.md` prohíbe configuraciones fijas en el código | Pendiente |
| 6 | Los comercios inactivos no aparecen | Es la regla de HU-03 (D5); sin ella la comparación y la búsqueda se contradirían | Pendiente |
| 7 | Con dos publicaciones del mismo comercio y el mismo precio para comparar, gana la de `fecha_captura` más reciente y, si coinciden, la de menor `id` | HU-02 dejó "un precio por comercio" sin decidir el empate | Pendiente |
| 8 | Índice sobre `publicacion (grupo_id)` | La clave foránea de HU-02 no tiene índice y la consulta por producto filtra por esa columna | Pendiente |
| 9 | El botón `Comparar precios` pasa a ser un enlace a `/productos/<id>` | HU-03 lo dejó "sin acción hasta HU-04" | Pendiente |
| 10 | Textos, estados y comportamiento de la página (G2, G3, G12, G13 y G16) | La HU no fija estos mensajes | Pendiente |
| 11 | Se resalta el precio más bajo; si hay empate se destacan todos; con un solo comercio no se destaca | La HU no dice qué pasa con empates ni con un solo comercio | Pendiente |
| 12 | El enlace al comercio solo se muestra si la `url` es `http://` o `https://`, y abre en una pestaña nueva | La `url` viene del scraping de una web externa; un valor como `javascript:` sería un riesgo | Pendiente |
| 13 | La ruta de precios la atiende la misma función del catálogo (`ProductosFunction`) | Evita una función nueva y más conexiones a la base | Pendiente |

## Fuera del contrato (decide el DEV)

- La consulta SQL exacta y el nombre del índice, mientras se cumpla lo de B, C y F.
- La estructura de módulos de la API y de la web, los componentes de React y el estilo visual.
- Cómo se calcula la antigüedad (en SQL o en Node), mientras se cumpla B7.
- Cómo se formatea la fecha en la web, mientras salga `dd/mm/aaaa hh:mm` en la hora del Perú.
- Cómo se leen los parámetros de Parameter Store (caché por contenedor), respetando ADR-0010.

## Preguntas abiertas para el humano

1. **Forma de la respuesta (decisión 1):** un objeto `{ producto, precios }`, con `precioComparacion` en cada precio y el
   nombre del comercio. Se aparta de lo que dice el ADR-0007 ("lista") y del TDD (`precio`). ¿Se aprueba y se actualizan el
   ADR y el TDD al cerrar HU-04?
2. **404 (decisión 2):** un `id` inexistente, no numérico o sin precios activos responden 404. ¿O prefieres 400 para el que
   no es un número?
3. **Un precio por comercio y empates (decisiones 3 y 7):** gana la publicación con el menor precio para comparar; con empate,
   la más reciente. ¿Se aprueba?
4. **Horas de vigencia (decisión 5):** ¿se configuran con `HORAS_PRECIO_VIGENTE` (valor inicial 24) en Parameter Store, o 24
   horas fijas en el código? La primera opción exige un parámetro más en la plantilla.
5. **Fecha en la web (decisión 4):** `08/12/2026 04:05` en la hora del Perú. ¿Se aprueba el formato?
6. **Destacado y enlace (decisiones 11 y 12):** se resaltan todos los comercios que empatan en el precio más bajo; con un solo
   comercio no hay insignia; el enlace solo se muestra para `http` y `https`. ¿Se aprueba?
7. **Índice en `publicacion (grupo_id)` (decisión 8):** requiere una migración nueva que el DEV ejecuta con tu confirmación.
8. **Aprobación de las decisiones propuestas 1 a 13**, o los cambios que correspondan.
9. **ADR-0007, TECH-DESIGN y Jira KAN-4:** ¿se actualizan al cerrar HU-04?

## Changelog

| Versión | Fecha | Cambio | Motivo | Aprobado por |
|---|---|---|---|---|
| v1 | 2026-12-09 | Versión inicial | Inicio de HU-04 (KAN-4) | — |
