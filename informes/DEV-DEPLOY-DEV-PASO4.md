# Informe DEV — DEPLOY dev, paso 4 (parámetros de configuración)

Fecha: 2026-12-10 · Entorno: `dev` · Cuenta 467763720710 · `us-east-2` · Perfil `AGENT-DEVELOPER-DMC`
Documentos: `DEPLOY-PLAN.md` (paso 4), `contratos/CONTRATO-HU-01.md`, `scraper/src/config/comercios.js`, `.env.example`.
Autorización: humano, vía LEAD (carga de los 4 numéricos; OK explícito al JSON de comercios).

## Parámetros cargados (todos `String`, versión 1, sin `--overwrite`; no son secretos)

| Parámetro | Valor | Origen |
|---|---|---|
| `/comparador/dev/UMBRAL_SIMILITUD` | `0.6` | `.env.example`; CONTRATO-HU-02 U2 |
| `/comparador/dev/UMBRAL_BUSQUEDA` | `0.3` | `.env.example`; CONTRATO-HU-03 H1/H2 |
| `/comparador/dev/RESULTADOS_POR_PAGINA` | `20` | `.env.example`; CONTRATO-HU-03 H1/H2 |
| `/comparador/dev/HORAS_PRECIO_VIGENTE` | `24` | `.env.example` (valor inicial) |
| `/comparador/dev/comercios` | JSON de abajo (482 bytes) | ver "Origen" |

## JSON de `/comparador/dev/comercios`

```json
{"comercios":[{"slug":"wong","nombre":"Wong","activo":true,"url":"https://www.wong.pe","tipo":"json","limitePeticionesPorSegundo":2},{"slug":"plaza-vea","nombre":"Plaza Vea","activo":true,"url":"https://www.plazavea.com.pe","tipo":"json","limitePeticionesPorSegundo":2},{"slug":"metro","nombre":"Metro","activo":true,"url":"https://www.metro.pe","tipo":"json","limitePeticionesPorSegundo":2}],"busquedas":["leche","arroz","azúcar","atún","aceite"],"maxResultadosPorBusqueda":100}
```

### Origen de cada dato

- Dominios, `tipo: "json"` (plataforma VTEX) y slugs/nombres (`wong`/`Wong`, `plaza-vea`/`Plaza Vea`,
  `metro`/`Metro`): `CONTRATO-HU-01.md` ("Formato de las webs", "Nombres que no se negocian").
- `limitePeticionesPorSegundo: 2`, `busquedas` y `maxResultadosPorBusqueda: 100`: ejemplo del
  contrato HU-01 (decisiones 4 y 30) y `.env.example`.
- `activo: true` en los tres: el paso 6 del plan espera `comerciosOk` = 3.

### Claves opcionales vacías

`marcas`, `terminosGenericos`, `variantes` y `palabrasVacias` **no se incluyeron**: el repo solo las
documenta con ejemplos, sin valores definidos. El parser las trata como vacías, así que la agrupación
(HU-02) corre sin diccionarios en `dev` hasta que se decida su contenido.

## Verificaciones

- **Web (GET de solo lectura, UA `comparador-verificacion/1.0`):** página principal `200` en las tres;
  `/api/catalog_system/pub/products/search?ft=leche&_from=0&_to=0` responde `206 application/json`
  en las tres.
- **`robots.txt`:** ninguna web prohíbe `/api/`; Metro prohíbe solo `/buscapagina/*`.
- **Antes de cargar:** el JSON pasó `parseComerciosConfig` (el parser del orquestador), sin AWS.
- **Después de cargar:** `aws ssm get-parameter` devuelve tipo `String`, versión `1`; el valor leído de
  AWS es idéntico al propuesto y `parseComerciosConfig` lo acepta (3 comercios: wong, plaza-vea, metro).

## Fuera de alcance (no se hizo)

Smoke tests, invocar el orquestador, migraciones, cambios de infraestructura. Sin cambios de código ni
variables de entorno nuevas.
