# Encargo — DEV — HU-02 v5 (no mezclar productos distintos en un mismo grupo)

**De:** LEAD · **Fecha:** 2026-12-09 · **Rama:** `feature/hu-02-v5`. Sale de `main` `5a13abc` más el
contrato v5 (PR #19). HU-02 v4, HU-03 y HU-04 ya están en `main` con veredicto en verde.

1. **Documento de trabajo:** `contratos/CONTRATO-HU-02.md`, **versión v5** (Aprobado el 2026-12-09).
   Léelo completo. Es la única especificación: no leas otros encargos.

2. **Alcance: solo lo nuevo de la v5.** Todo lo demás de HU-02 ya está construido y en verde. No lo
   cambies, salvo lo que la v5 pida.
   - **Paso 6 del algoritmo y sección S (decisión 28):** para agrupar dos productos cuyos restos
     tienen contenido, los dos restos deben tener **las mismas palabras** (sin contar
     `palabrasVacias`) y **los mismos números**. Recién entonces se aplica `similarity()` contra el
     umbral.
   - **Decisión 29:** las palabras `twopack`, `tripack`, `fourpack` y `sixpack`, y `paquete N`
     junto a un tamaño por unidad, cuentan como multipaquete y van a `multiplo`.
   - **Decisión 30:** si el envase (`presentacion`) aparece en un solo producto, los dos productos
     siguen siendo compatibles. Dos envases distintos no lo son (caso V8).
   - **Decisión 31 (sección D y caso D5):** clave opcional `palabrasVacias` en el JSON de comercios,
     validada igual que las demás claves.
   - **Sección RG (decisión 32):** comando nuevo `npm run db:reagrupar` (casos RG1 a RG10).
   - Los nombres de la v5 que no se negocian: el comando, el log `"Reagrupación terminada"` y sus
     campos, y la clave `palabrasVacias`.

3. **Mapa de rutas:** la sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas:**
   `scraper/**`, `shared/**`, `db/**`, `infra/**`, `api/**`, `web/**`, `package.json`,
   `package-lock.json`, `.env.example`, la configuración de lint e `informes/DEV-*.md`. No abras ni
   leas `tests/**` ni `jest.config.js`.

4. **Base de datos:**
   - Si la v5 te hace pensar en una migración, **pregunta antes**. El contrato no pide columnas
     nuevas.
   - **`db:reagrupar` no puede bloquear tablas** (caso RG6 y `CLAUDE.md` §9).
   - Las pruebas de integración usan `comparador_test`. **Nunca ejecutes `db:reagrupar` contra
     `comparador_dev`:** esa base la reagrupa el LEAD con autorización del humano.
   - Mientras corres la integración, avisa al TESTER para que no corra la suya a la vez: las dos
     corridas comparten la base y se pisan.

5. **No toques AWS.** Está prohibido ejecutar `aws`, `sam deploy` o `sam sync` contra la cuenta. Sí
   puedes usar `sam validate --lint` y `sam build`. `db:reagrupar` no entra en la plantilla ni en
   el build (caso RG10).

6. **Entorno:** Node **22.23.4** y npm 10. Comprueba `node -v` antes de construir. Si la terminal
   arranca con otra versión, usa la 22 solo para tus comandos y dilo en el informe.

7. **Resiliencia y valores fijos** (`CLAUDE.md`): no escribas en el código listas de palabras,
   diccionarios ni umbrales. Llegan por configuración (casos D4 e I7).

8. **Commits:** solo de tus rutas y con el prefijo `[DEV]`. No hagas push ni merge.

9. **Informe:** `informes/DEV-HU-02-V5.md`, con lo que se creó, los comandos que ejecutaste y su
   resultado (con la versión de Node) y lo que quedó `NO VERIFICADO`.

10. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
    llegan como una nueva versión del contrato.

11. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA DEV: <resumen> — informes/DEV-HU-02-V5.md`, y se lo mandas al LEAD
    (`proyectogrupo4-a9`).
