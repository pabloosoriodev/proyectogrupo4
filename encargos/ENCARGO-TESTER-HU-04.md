# Encargo — TESTER — HU-04

**De:** LEAD · **Fecha:** 2026-12-09 · **Rama:** `feature/hu-04-comparacion`

1. **Documento de trabajo:** `contratos/CONTRATO-HU-04.md`, **versión v2** (Aprobado) y el contrato de la
   API `openapi.yaml` v0.3.0. Léelos completos. Son la única spec: no leas otros encargos.
2. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas:**
   `tests/**`, `tests/fixtures/**`, `jest.config.js`, `informes/TESTER-*.md`. **No toques `openapi.yaml`.**
   No abras ni leas las rutas del DEV (`api/**`, `shared/**`, `web/**`, `db/**`, `infra/**`, …).
3. **Tarea:** pruebas de caja negra para todos los casos del contrato (A a H), sobre la interfaz
   observable:
   - **API:** `GET /v1/productos/{id}/precios` contra la API local (`npm run dev:api`, con los ayudantes que
     ya usan las pruebas de HU-03), con los datos que **tú preparas por `INSERT`** en `comercio`,
     `publicacion` y `producto_grupo` de `comparador_test`. Las respuestas 200, 404 y 503 se validan
     contra `openapi.yaml`.
   - **Tiempo:** `actualizadoHoy` depende de la antigüedad: siembra `fecha_captura` con desplazamientos
     relativos a la hora actual (por ejemplo hace 23 y hace 25 horas) y prueba también el caso límite con
     `HORAS_PRECIO_VIGENTE` distinta (B7 y E1).
   - **Web:** la página `/productos/<id>` con **jest + jsdom** y `fetch` falso (nunca la API real). La
     prueba de HU-03 que dice que el botón `Comparar precios` "no tiene acción" (J13) **deja de ser
     cierta**: reemplázala por la del caso G1.
   - **Base de datos, plantilla y configuración:** el índice nuevo por consulta al catálogo (F), la
     plantilla `infra/template.yaml` por lectura del YAML (H) y la variable `HORAS_PRECIO_VIGENTE` (E).
   Los casos que solo se verifican por revisión van al informe con la revisión sugerida.
4. **Base de datos:** las pruebas que necesitan el índice nuevo quedan escritas y se marcan
   `NO EJECUTADAS` hasta que la migración del DEV esté aplicada (la aplica el DEV o el LEAD, con
   confirmación del humano). No crees tablas, índices ni extensiones tú. La base es el contenedor local
   (`DB_PORT=55432` en el `.env`; no lo cambies). Las pruebas no deben depender de lo que haya en el `.env`
   del usuario: entrega tú las variables que cada proceso necesita (incluida `HORAS_PRECIO_VIGENTE`).
5. **No llames a AWS** en ninguna prueba.
6. **Entorno:** el proyecto exige Node 22.23.4; comprueba `node -v` e indícalo en el informe (si es otra,
   antepón `C:\Users\USER\AppData\Local\nvm\v22.23.4` al `PATH` solo para tus comandos). SAM CLI está en
   `C:\Program Files\Amazon\AWSSAMCLI\bin` si lo necesitas para `sam validate`.
7. **Commits:** solo de tus rutas y con el prefijo `[TESTER]`. No hagas push ni merge.
8. **Informe:** `informes/TESTER-HU-04.md` con la tabla caso del contrato → prueba, cómo se ejecutan y qué
   quedó `NO VERIFICADO` / `NO EJECUTADO`.
9. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas llegan
   como una nueva versión del contrato.
10. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA TESTER: <resumen> — informes/TESTER-HU-04.md`.
