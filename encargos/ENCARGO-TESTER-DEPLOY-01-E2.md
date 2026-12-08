# Encargo — TESTER — DEPLOY-01, entrega 2

**De:** LEAD · **Fecha:** 2026-12-08 · **Rama:** `feature/deploy-01-entrega-2`

1. **Documento de trabajo:** `contratos/CONTRATO-DEPLOY-01.md`, **versión v3.1** (Aprobado). Léelo
   completo. Es la única spec: no leas otros encargos.
2. **Alcance: entrega 2 = secciones D, G y H** (casos D1–D13, G1–G8, H0–H6). La entrega 1 ya está en
   verde; reutiliza tus ayudantes (`tests/helpers/plantillaSam.js`, `tomlMinimo.js`, etc.).
3. **Mapa de rutas:** sección `## Propiedad de rutas` de `CLAUDE.md`. **Solo tocas tus rutas:**
   `tests/**`, `tests/fixtures/**`, `jest.config.js`, `informes/TESTER-*.md`. No abras ni leas las
   rutas del DEV (`infra/**`, `db/**`, `shared/**`, `scraper/**`, `api/**`, `web/**`, …).
4. **Tarea:** pruebas de caja negra:
   - **D:** lectura del YAML de `infra/template.yaml` y de `infra/samconfig.toml` (con las
     etiquetas de CloudFormation), incluida la condición `HabilitarWeb` (con `false` no existen
     bucket, distribución ni sus salidas) y los dos entornos. Los casos de la plantilla que
     requieren `sam validate` (D9) se ejecutan con SAM CLI **si está en el `PATH`**; si no, quedan
     `NO EJECUTADOS`.
   - **G y H:** los scripts `deploy:dev`, `deploy:prod` y `deploy:web` se prueban con **`sam`, `aws`
     y `git` falsos** en el `PATH` y repositorios git temporales (rama, cambios sin commit, etiqueta,
     versión de Node). Verifica el orden exacto de comandos, los códigos de salida y el prefijo
     `DEPLOY BLOQUEADO: `. **Nunca** se llama a AWS real.
5. **Base de datos:** si algún caso la necesita, usa `comparador_test` del contenedor local
   (`DB_PORT=55432` en el `.env`; no lo cambies). No crees tablas, roles ni extensiones.
6. **Entorno:** el contrato exige Node 22.23.4; comprueba `node -v` e indícalo en el informe.
7. **Commits:** solo de tus rutas y con el prefijo `[TESTER]`. No hagas push ni merge.
8. **Informe:** `informes/TESTER-DEPLOY-01-E2.md` con la tabla caso del contrato → prueba, cómo se
   ejecutan y qué quedó `NO VERIFICADO` / `NO EJECUTADO`.
9. **Si el contrato no dice algo, no lo decidas:** escribe la pregunta al LEAD. Las respuestas
   llegan como una nueva versión del contrato.
10. **Aviso de vuelta:** al terminar, tu último mensaje empieza exactamente con
    `ENTREGA TESTER: <resumen> — informes/TESTER-DEPLOY-01-E2.md`.
