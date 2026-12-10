# Veredicto — E2E de buscar y comparar precios (HU-03 + HU-04)

**Fecha:** 2026-12-09 · **LEAD** · **Rama:** `chore/e2e-buscar-comparar-precios` (PR #15)
**Spec:** `CONTRATO-HU-03.md` v3.1 y `CONTRATO-HU-04.md` v2 (la unidad no tiene contrato propio: es una prueba de extremo a extremo
sobre dos contratos ya aprobados)
**Entregas:**
- TESTER `53f99f6` y `a1bae99` — `informes/TESTER-E2E-BUSCAR-COMPARAR.md`
- DEV `e28df9f` — `informes/DEV-E2E-BUSCAR-COMPARAR.md`

## Resultado

**🟢 Cumple (vuelta 1 resuelta).** La prueba E2E pasa en un navegador real contra la app local con datos reales, y el lint, las
pruebas y la auditoría están en verde en un clon limpio de la rama. La vuelta 1 fue al TESTER (formato) y se resolvió; el empaquetado
(dependencia, script e ignorados) lo entregó el DEV.

## Cómo se verificó

Con **Node v22.23.4 / npm 10.9.9** y Playwright 1.65.2 (Chromium), en un `git clone` limpio de la rama y en la carpeta de trabajo.

| Comando | Resultado |
|---|---|
| `npm ci` (clon limpio) | código 0 |
| `npm run lint` (clon limpio) | código 0 |
| `npm run lint` (carpeta de trabajo, con los reportes de Playwright presentes) | código 0 |
| `npm run test` (clon limpio; el arnés en otro puerto, ver "Observaciones") | 12 suites, **131 pasan y 1 omitida** |
| `npm audit --omit=dev` | 0 vulnerabilidades |
| Jest no recoge el E2E (`jest --listTests`) | 0 archivos de `tests/e2e` |
| `npm run test:e2e` con `BASE_URL=http://localhost:5174` (web y API locales, `comparador_real`) | **1 de 1 pasa** (Chromium real) |

## Flujo cubierto

Abrir `/buscar` → buscar `leche condensada` (HU-03 J1, J3, J5, J6, J12) → ver los productos → pulsar `Comparar precios` (HU-04 G1) →
ver el encabezado, una fila por comercio con `S/ <2 decimales>`, el orden ascendente y «Más barato» (HU-04 G3, G4, G7, G15, B4).

## Devoluciones (vuelta 1)

- **Al TESTER:** `tests/e2e/playwright.config.js` no cumplía Prettier y `npm run lint` fallaba en un clon limpio. Corregido en `a1bae99`.
- **Al DEV (empaquetado, sin contrato):** confirmar la dependencia `@playwright/test`, agregar el script `test:e2e` e ignorar los reportes
  generados en `.gitignore`, `.prettierignore` y `eslint.config.js` (sin eso, `npm run lint` fallaba con 502 errores en la carpeta de
  trabajo). Hecho en `e28df9f`.

## Propiedad de rutas

| Commit | Prefijo | Archivos | Resultado |
|---|---|---|---|
| `53f99f6`, `a1bae99` | `[TESTER]` | `tests/e2e/**` e `informes/TESTER-E2E-BUSCAR-COMPARAR.md` | 🟢 rutas del TESTER |
| `e28df9f` | `[DEV]` | `.gitignore`, `.prettierignore`, `eslint.config.js`, `package.json`, `package-lock.json`, `informes/DEV-E2E-BUSCAR-COMPARAR.md` | 🟢 rutas del DEV |

El DEV no incluyó `skills-lock.json`, `.agents/**`, `dashboard/**` ni los `.zip`. Sin hallazgos.

## Observaciones

- **La E2E no es autosuficiente:** necesita la web y la API ya levantadas y con datos (no arranca nada por sí sola); por defecto apunta a
  `http://localhost:5173` (cámbialo con `BASE_URL`). No forma parte de `npm run test`. No sirve como control automático en un pipeline
  sin una base sembrada.
- **Arnés de las pruebas unitarias y el puerto 3000:** `tests/unit/conexionSsl.test.js` (DoD 14) se niega a correr si algo ya escucha en
  `localhost:3000`. El DEV lo vio como «2 fallos previos». No es un defecto del código: con `TEST_API_URL=http://localhost:3199` pasan todas.
- **Prueba de que puede fallar:** el TESTER invirtió el orden esperado, la prueba falló y volvió a verde al revertirlo. **El LEAD no
  repitió esa prueba de rojo.**
- **Archivos en la carpeta de trabajo que no son de este PR:** `skills-lock.json` y `.agents/skills/playwright-e2e-test/` (la skill nueva;
  ruta solo de LEAD o humano), `dashboard/estado.js`, `adrs/ADRs.zip` y `hus/HUs.zip`.

## NO VERIFICADO

- G5 (oferta con regular tachado), G8, G9, G10, G12, G13 y G16 **en un navegador real**: los datos reales de hoy no permiten forzarlos y el
  humano decidió no interceptar la API. Siguen cubiertos por `tests/web/producto.test.js` (jsdom).
- La prueba usa la primera tarjeta y no fija nombres ni importes: depende de los datos de la base.
- Ejecución en un pipeline de CI (no existe).

## Para cerrar

> **Superado:** ver «Cierre (2026-12-09)» al final. Este texto se conserva tal como se escribió al dictar el veredicto.

La unidad cumple. Queda el PR #15 para que el humano lo acepte; no se hizo merge.

## Cierre (2026-12-09)

- **Mergeado a `main`** con el PR #15.
- **Los NO VERIFICADO quedan aceptados por el humano** (confirmado el 2026-12-09). Los casos que no se ven en navegador siguen cubiertos con jsdom en `tests/web/producto.test.js`.
- La prueba no se volvió a correr tras la v5 de HU-02: en esta máquina falta instalar el navegador de Playwright.
