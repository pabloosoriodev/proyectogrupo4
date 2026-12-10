# Encargo — TESTER — HU-02 v5 (no mezclar productos distintos en un mismo grupo)

**De:** LEAD · **Fecha:** 2026-12-09 · **Rama:** `feature/hu-02-v5`. Sale de `main` `5a13abc` más el
contrato v5 (PR #19). HU-02 v4, HU-03 y HU-04 ya están en `main` con veredicto en verde.

1. **Documento de trabajo:** `contratos/CONTRATO-HU-02.md`, **versión v5** (Aprobado el 2026-12-09).
   Léelo completo. Es la única especificación: no leas otros encargos.

2. **Alcance: pruebas de caja negra solo para lo nuevo de la v5.**
   - **Sección S:** casos S1 a S13. Usan nombres reales de `comparador_dev`, que en tus pruebas
     reproduces con la web VTEX falsa.
   - **Caso V9:** el envase aparece en un solo producto.
   - **Caso D5:** `palabrasVacias` inválida.
   - **Caso U1 ajustado:** el par de productos debe tener las mismas palabras y los mismos números.
   - **Sección RG:** casos RG1 a RG10, del comando `npm run db:reagrupar`. RG1 y RG2 parten de una
     base con grupos de la v4, que siembras tú en `comparador_test`.
   - **Casos G9 y G9c:** se ajustó su redacción a la regla v5.
   - Las pruebas de la v4 que ya están en verde siguen igual. Si alguna contradice la v5, avísalo
     en lugar de cambiarla en silencio.

3. **Mapa de rutas:** la sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas:**
   `tests/**`, `tests/fixtures/**`, `jest.config.js` e `informes/TESTER-*.md`. No leas el código del
   DEV (`scraper/`, `shared/`, `db/`, `api/`, `web/`). Pruebas por la interfaz observable: el
   comando, la base y los logs.

4. **Base de datos:**
   - Usa solo `comparador_test`. **Nunca toques `comparador_dev`.**
   - Mientras corres la integración, avisa al DEV para que no corra la suya a la vez: las dos
     corridas comparten la base y se pisan.

5. **RG6, sin bloqueos:** si no puedes observarlo de forma fiable (por ejemplo, con una consulta
   que corre en paralelo mientras se reagrupa), déjalo como `NO VERIFICADO` y explica por qué.

6. **No toques AWS.** Entorno: Node **22.23.4** y npm 10. Comprueba `node -v`.

7. **Commits:** solo de tus rutas y con el prefijo `[TESTER]`. No hagas push ni merge.

8. **Informe:** `informes/TESTER-HU-02-V5.md`, con los casos cubiertos y dónde está cada uno, el
   comando para correrlos, el resultado (con la versión de Node) y lo que quedó `NO VERIFICADO`.

9. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD.

10. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA TESTER: <resumen> — informes/TESTER-HU-02-V5.md`, y se lo mandas al LEAD
    (`proyectogrupo4-f2`).
