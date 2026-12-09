# ADR 0007: API REST de solo lectura con contrato OpenAPI escrito primero

## Estado

Aceptado — modificado el 2026-11-10 por CAMBIO-01 (PRD v1.2) y el 2026-12-09 por HU-03 y HU-04

## Contexto

La web pública consume la API de lectura (API Gateway + Lambda, ADR 0001). Las HUs del MVP
requieren tres operaciones: buscar productos agrupados (HU-03), ver los precios de un producto en
cada comercio con fecha de captura (HU-04) y listar categorías para el filtro (HU-03). El equipo
que construye trabaja con un TESTER y un DEV independientes que no ven el trabajo del otro, por lo
que necesitan un contrato común explícito.

## Decisión

La API es **REST/JSON de solo lectura**, versionada bajo `/v1`, expuesta con API Gateway HTTP API.
Su contrato vive en **`openapi.yaml`** en el repositorio y se escribe **antes** de implementar.
Endpoints del MVP:

- `GET /v1/productos?q=&marca=&categoria=&page=` → productos agrupados, con paginación:
  `{ productos: [{ id, nombre, marca, tamano, precioMin, cantidadComercios }], marcas, total, pagina,
  porPagina }`. El término `q` es obligatorio (2 a 100 caracteres). `id` es texto; `tamano` va sin ñ y
  ya formateado (`"1.5 L"`, `"400 g"`, `"6 x 330 ml"`; nulo si no hay); `precioMin` es un número en
  soles; `marcas` lista las marcas de todas las coincidencias (sin aplicar el filtro `marca`) para el
  selector de la web.
- `GET /v1/productos/{id}/precios` → un elemento por comercio activo, ordenado de menor a mayor precio
  para comparar (PRD RN-7): `{ producto: { id, nombre, marca, tamano }, precios: [{ comercio,
  precioRegular, precioOferta, precioComparacion, url, fechaCaptura, actualizadoHoy }] }`. Si un
  comercio tiene varias publicaciones del mismo producto, se usa la de menor precio para comparar.
  `actualizadoHoy` es falso cuando el precio supera `HORAS_PRECIO_VIGENTE` (24 horas). Un `id`
  inexistente, no numérico o sin precios activos responde 404. Precios en soles.
- `GET /v1/categorias` → `[{ id, nombre }]`, solo las categorías con productos con publicaciones activas.
- Errores: cuerpo `{ "message": ... }` (400 por entrada inválida, 404 por producto inexistente, 503 si la
  base de datos no responde).

El dueño del contrato es el equipo de construcción vía el LEAD; cualquier cambio pasa primero
por `openapi.yaml`.

## Alternativas consideradas

- **REST sin contrato formal (code-first)** — más rápido al arrancar. No se eligió porque el
  TESTER no tendría un documento independiente del código del DEV contra el cual escribir pruebas,
  y las divergencias se descubrirían tarde.
- **GraphQL con AppSync** — flexible para pantallas futuras. No se eligió por la complejidad
  extra para tres consultas simples, porque su free tier es temporal y porque complica el cacheo
  HTTP en CloudFront.

## Consecuencias

- TESTER y DEV trabajan contra el mismo documento; las respuestas pueden validarse
  automáticamente contra el esquema en los tests.
- Respuestas GET cacheables en CloudFront/API Gateway, aliviando a la instancia pequeña de RDS.
- **Trade-off:** `openapi.yaml` debe mantenerse al día con cada cambio; si se desactualiza, el
  contrato pierde valor y genera falsos verdes o rojos.
- Las funciones de comercios, administradores y soporte (promociones, usuarios, quejas) no forman
  parte de este contrato; requerirán endpoints autenticados en una decisión futura.

## Registro de cambios

| Fecha | Cambio | Decidido por |
|---|---|---|
| 2026-11-10 | Precios por comercio con `precioRegular` y `precioOferta`, ordenados por precio para comparar, en soles (CAMBIO-01) | Humano (pabloosoriodev) |
| 2026-12-08 | HU-03: la búsqueda devuelve un objeto con paginación y `marcas` (no una lista), `tamano` sin ñ, `id` en texto, errores `{ "message": ... }` y categorías solo con productos activos. Contrato en `openapi.yaml` 0.2.0 y `contratos/CONTRATO-HU-03.md` | Humano |
| 2026-12-09 | HU-04: los precios van dentro de `{ producto, precios }`, con `precioComparacion`, un precio por comercio, `actualizadoHoy` configurable (`HORAS_PRECIO_VIGENTE`) y 404 para un producto inexistente. Contrato en `openapi.yaml` 0.3.0 y `contratos/CONTRATO-HU-04.md` | Humano |
