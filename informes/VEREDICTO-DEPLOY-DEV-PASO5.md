# VEREDICTO — Orden de `dev`, paso 5 (smoke tests)

**Fecha:** 2026-12-10 · **Rama:** `chore/dev-smoke-tests` · **Documento:** `DEPLOY-PLAN.md` ("Orden de acciones en `dev`")
**Ejecutó:** LEAD, con autorización del humano · DEV y TESTER: no intervinieron · **Veredicto: 🟢 VERDE**

## Pruebas (solo lectura, `curl` contra la API de dev)

URL base: `https://ulszexn7hl.execute-api.us-east-2.amazonaws.com` (salida `HttpApiUrl` del stack `comparador-dev`).

| Petición | Esperado | Resultado | Evidencia |
|---|---|---|---|
| `GET /v1/health` | 200, base alcanzable | 🟢 200 `{"status":"ok","db":"ok"}` (2,7 s, arranque en frío) | corrida del LEAD |
| `GET /v1/productos?q=leche` | 200, lista vacía (base vacía) | 🟢 200 `{"productos":[],"marcas":[],"total":0,"pagina":1,"porPagina":20}` | corrida del LEAD |
| `GET /v1/categorias` | 200, lista vacía | 🟢 200 `[]` | corrida del LEAD |
| `GET /v1/productos/1/precios` | 404, producto inexistente | 🟢 404 `{"message":"Producto no encontrado."}` | corrida del LEAD |

## Qué confirman

- La API llega a RDS con `comparador_api`, por SSL: `db: "ok"`.
- Las migraciones están aplicadas y `comparador_api` tiene `SELECT` sobre las tablas
  (`producto_grupo`, `categoria`, `publicacion`, `comercio`): las consultas no fallan.
- La Lambda lee los parámetros de Parameter Store: `porPagina` = 20 viene de `RESULTADOS_POR_PAGINA`.
- Cierra de forma indirecta lo que el veredicto del paso 3 dejó como `NO VERIFICADO` (tablas y
  permisos de lectura).

## NO VERIFICADO

- `GET /v1/productos/{id}/precios` con un producto real (200 con precios): requiere datos; se prueba
  tras el paso 6 (orquestador).
- Permisos de escritura de `comparador_scraper`, y lectura de `/comercios`, `UMBRAL_SIMILITUD` por el
  scraper: se comprueban en el paso 6.
- Los permisos de la API sobre `pgmigrations` (cerrados): no se probó que sea inaccesible.

## Para tener en cuenta

- Primera respuesta en frío de ~2,7 s (conexión a RDS al arrancar la Lambda). Las siguientes tardan
  menos (0,4 a 0,6 s). No es un fallo; conviene vigilarlo si hay un requisito de latencia.
- No hubo cambios de código, infraestructura ni de base de datos. Rutas: solo `DEPLOY-PLAN.md` e
  `informes/VEREDICTO-*` (rutas del LEAD).
