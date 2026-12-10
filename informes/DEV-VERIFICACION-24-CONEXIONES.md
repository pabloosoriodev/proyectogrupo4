# Informe DEV — La base aguanta más de 24 conexiones simultáneas (HU-03 no verificado #4)

Fecha: 2026-12-10 · Entorno: `dev` · RDS `comparador-dev` · `us-east-2` · Perfil `AGENT-DEVELOPER-DMC`
Documento: encargo del LEAD. Solo lectura: sin escrituras, sin cambios de parámetros ni de infraestructura,
sin invocar scraper ni orquestador.

## Método
- Usuario `comparador_api` (credencial leída de `/comparador/dev/db/api` a variable de entorno, sin mostrarla),
  SSL verificado (`DB_SSL_CA_PATH`/bundle global de RDS, `rejectUnauthorized`, módulo `pg` del repo).
- Una sola prueba: 30 conexiones simultáneas, cada una con `SELECT pg_sleep(20)`, más 1 conexión de muestreo
  que cuenta `pg_stat_activity` (de la base actual) cada 2 s.
- Durante la prueba, 10 GET secuenciales a la API de dev (5 a `/v1/health` y 5 a `/v1/productos?q=leche`).

## Resultados

| Dato | Valor |
|---|---|
| `max_connections` | 79 |
| `superuser_reserved_connections` | 3 → **76 utilizables** |
| Conexiones antes (incluye la de muestreo) | 1 (la de muestreo; ninguna de la app) |
| Conexiones abiertas con éxito | 30 de 30, **0 rechazadas**, 0 errores |
| **Pico medido con 30 abiertas** | **33** (30 de la prueba + muestreo + 2 de las Lambdas de la API que atendieron los GET) |
| Margen frente a 76 | **43 conexiones libres** en el pico (76 − 33); la prueba sola dejó 45 |
| Duración | 21,3 s |
| Conexiones después (incluye la de muestreo) | 3 |

Muestras cada 2 s: 31, 32, 33, 33, 33, 33, 33, 33, 33, 33.

### Respuestas de la API durante la prueba

Las 10 respuestas fueron **200**.

| # | Ruta | Estado | ms |
|---|---|---|---|
| 1 | /v1/health | 200 | 2822 |
| 2 | /v1/productos?q=leche | 200 | 2747 |
| 3 | /v1/health | 200 | 151 |
| 4 | /v1/productos?q=leche | 200 | 171 |
| 5 | /v1/health | 200 | 149 |
| 6 | /v1/productos?q=leche | 200 | 162 |
| 7 | /v1/health | 200 | 136 |
| 8 | /v1/productos?q=leche | 200 | 167 |
| 9 | /v1/health | 200 | 138 |
| 10 | /v1/productos?q=leche | 200 | 157 |

Las dos primeras (~2,8 s) incluyen arranque en frío de la Lambda y la conexión nueva a la base; el resto
tarda 136–171 ms. Ningún GET esperó 10 s.

## Conexiones después
Al cerrar las 30 conexiones, la base queda con 3 conexiones contadas: la de muestreo y 2 conexiones de
unos 31 s de antigüedad, todas de `comparador_api`. Las comprobé después: son las de las instancias Lambda
de la API (una por función) que se crearon con los GET de la prueba y siguen calientes. Antes de la prueba no
había ninguna. Las 30 conexiones de la prueba se cerraron todas; la diferencia con el "antes" (1) son esas 2
conexiones propias de la app, no fugas de la prueba.

## Conclusión
Con 30 conexiones simultáneas más la actividad de la API, el pico fue 33 de 76 utilizables: sin rechazos,
con 43 libres y la API respondiendo 200. Las 24 conexiones estimadas de la app (10+10+3+1) caben con holgura:
quedarían unas 52 libres de 76. (Es una prueba sobre dev con la base instanciada hoy; no mide carga de CPU
ni consultas reales concurrentes.)

## Notas
- Un primer intento falló antes de conectar (opción `checkServerIdentity: undefined` inválida en mi script);
  no llegó a abrir ninguna conexión. La prueba de arriba es la única que se ejecutó.
- Variables de entorno nuevas: ninguna. Ningún secreto en pantalla ni en este informe.
