# Informe DEV — Verificación de conexiones a RDS (HU-03 NO VERIFICADO #4)

Fecha: 2026-12-10 · Entorno: `dev` · `us-east-2` · RDS `comparador-dev` (db.t4g.micro) · Perfil `AGENT-DEVELOPER-DMC`
Autorizado por el humano vía LEAD: solo lectura de `max_connections` y una carga ligera y acotada. Sin
cambios de código, infraestructura ni base; sin escrituras; no se invocó el orquestador.

## Método

- Conexión con `psql` 17.12 como `comparador_api` (credencial leída de `/comparador/dev/db/api` por
  variable de entorno, sin mostrarla), `sslmode=verify-full` con el bundle global de RDS.
- `SHOW max_connections` y `SHOW superuser_reserved_connections`.
- Carga: 20 trabajadores en paralelo durante 55 s, cada uno en bucle sobre `GET /v1/productos?q=leche`,
  `GET /v1/productos/575/precios` y `GET /v1/categorias` en
  `https://ulszexn7hl.execute-api.us-east-2.amazonaws.com`.
- Muestreo cada 2 s (una sola sesión, `\watch 2`):
  `SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()`. La cifra incluye la
  sesión del propio muestreador; la columna "sin muestreador" la descuenta.

## Resultados

| Dato | Valor |
|---|---|
| `max_connections` | **79** |
| `superuser_reserved_connections` | 3 (quedan 76 para usuarios normales) |
| Conexiones en reposo (antes de la carga) | 1 (sin muestreador; una instancia de la API aún tibia) |
| **Pico observado durante la carga** | **11 en total = 10 de la aplicación** (+1 del muestreador) |
| Usuarios con sesión | solo `comparador_api` (ninguna del scraper: no había orquestador en curso) |
| Tras la carga (instancias aún tibias) | 10 de la aplicación, estables |
| Concurrencia de cuenta (Lambda) | 10 (cuota de la cuenta; dev sin concurrencia reservada) |
| Margen frente a `max_connections` | 79 − 11 = 68 libres (76 − 10 = 66 sobre las no reservadas) |

Peticiones: 92 en 55 s, **88 × `200` y 4 × `503`**. Los `503` son estrangulamiento de Lambda por la cuota
de 10 (CloudWatch registra 37 `Throttles` de `ProductosFunction` en los últimos 15 min). Rendimiento
bajo por arranques en frío y por conexiones TCP a API Gateway que esperan 10 s (aviso del LEAD); no se
tomó como fallo de la API.

## Conclusión

1. Cada instancia de Lambda con base usa **1 conexión**, como supone `DEPLOY-PLAN`: el pico de 10
   conexiones de aplicación coincide exactamente con las 10 instancias que permite la cuota.
2. En `dev` el tope es la cuota (10 ≪ 76): el margen es amplio y no hay riesgo de agotar `max_connections`.
3. **Lo que NO queda demostrado:** la estimación de 24 conexiones (de ~80) para el despliegue con más
   concurrencia no se pudo medir, porque en `dev` la cuota impide pasar de 10. La cifra se confirma
   con la aritmética (1 conexión por instancia × concurrencia máxima configurada ≤ 76), no con una medición
   a esa escala. Mientras la suma de concurrencias reservadas/máximas de las funciones con base sea
   ≤ ~70, `max_connections = 79` alcanza. Medir 24 reales exigiría subir la cuota de cuenta, fuera del
   alcance autorizado.
4. Scraper: sin orquestador en curso no se observó ninguna conexión suya. Por diseño usa 1 por instancia
   de `ScraperFunction`, que comparte la cuota de 10 con la API (si el orquestador corre a la vez que
   tráfico de la API, el total sigue acotado a 10 en `dev`).
