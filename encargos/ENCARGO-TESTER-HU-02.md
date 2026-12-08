# Encargo — TESTER — HU-02

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/hu-02-agrupacion`

1. **Documento de trabajo:** `contratos/CONTRATO-HU-02.md`, **versión v3** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos ni el ADR-0005 como fuente alternativa (lo
   que importa de él ya está en el contrato).
2. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas:**
   `tests/**`, `tests/fixtures/**`, `jest.config.js`, `informes/TESTER-*.md`. No abras ni leas las
   rutas del DEV (`scraper/**`, `shared/**`, `db/**`, `infra/**`, …).
3. **Tarea:** pruebas de caja negra para todos los casos del contrato (N1–N7, G1–G12, V1–V8,
   E1–E6, U1–U4, M1–M6, D1–D4, P1, R1–R7, I1–I8), sobre la interfaz observable:
   - el comando `npm run scrape:local` (el mismo de HU-01);
   - las tablas `publicacion` y `producto_grupo`;
   - **servidores falsos de comercio** con el formato VTEX de `CONTRATO-HU-01.md`, cuyos productos
     llevan los `productName` y `brand` de los casos. **Nunca** las webs reales;
   - la DLQ local y los logs JSON.

   Los casos que solo se verifican por revisión (U2, U3, D4, I1–I8, I7) van al informe con la
   revisión sugerida.
4. **Valores de similitud:** los de E5 (≈ 0.29) están calculados a mano. **Confírmalos con
   `pg_trgm`** contra la base de pruebas; si no coinciden con el contrato, no los ajustes: escribe
   la pregunta al LEAD.
5. **Base de datos:** las pruebas de integración usan `comparador_test`, que crea y migra el
   humano (decisión 29 de HU-01). Las pruebas que necesitan `producto_grupo` quedan escritas y se
   marcan `NO EJECUTADAS` mientras la migración de HU-02 no esté aplicada allí. No crees tablas ni
   extensiones tú. Nunca borres datos de `comparador_dev`.
6. **Configuración de las pruebas:** los diccionarios (`marcas`, `terminosGenericos`, `variantes`)
   salen del JSON de `COMERCIOS_CONFIG_PATH`. Usa los valores iniciales de la sección D del
   contrato en tus fixtures.
7. **Commits:** solo de tus rutas y con el prefijo `[TESTER]`. No hagas push ni merge.
8. **Informe:** `informes/TESTER-HU-02.md` con la tabla caso del contrato → prueba, cómo se
   ejecutan y qué quedó `NO VERIFICADO` / `NO EJECUTADO`.
9. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
   llegan como una nueva versión del contrato.
10. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA TESTER: <resumen> — informes/TESTER-HU-02.md`.
