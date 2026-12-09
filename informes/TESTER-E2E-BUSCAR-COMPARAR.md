# Informe TESTER — E2E buscar y comparar precios (HU-03 + HU-04)

**Contratos:** `CONTRATO-HU-03.md` v3.1 y `CONTRATO-HU-04.md` v2
**Spec:** `tests/e2e/comparar-precios.spec.js` · **Config:** `tests/e2e/playwright.config.js`
**Resultado:** 1 prueba, verde (Chromium, app local en `http://localhost:5173`, datos reales, solo lectura).

## Caso del contrato → paso de la prueba

| Caso | Paso (`test.step`) | Verificación |
|---|---|---|
| HU-03 J1 | Dado que abro `/buscar` | Texto `Escribe un producto, marca o categoría para buscar.` visible |
| HU-03 J3, J12 | Cuando busco `leche condensada` | La URL contiene `q=leche+condensada` |
| HU-03 J5, J6 | Entonces veo los productos | `<N> producto(s) encontrado(s) para «leche condensada»` |
| HU-04 G1 | Cuando pulso `Comparar precios` | La URL pasa a `/productos/<id>` |
| HU-04 G3 | Entonces veo el encabezado | Enlace `Volver a la búsqueda` visible |
| HU-04 G4, G15 | Entonces una fila por comercio | Cada fila trae `S/ <2 decimales>` |
| HU-04 B4, G4 | Entonces orden ascendente | Los precios para comparar (sin el `<del>`) están de menor a mayor |
| HU-04 G7 / G11 | Entonces el más barato destacado | `.precio--mas-barato` contiene `Más barato`; con un solo comercio, el aviso de G11 |

## Cómo correrla

```
npx playwright test tests/e2e/comparar-precios.spec.js --config tests/e2e/playwright.config.js
npx playwright show-report tests/e2e/playwright-report
```

Requiere la web y la API levantadas. El reporte HTML guarda traza y video de cada corrida.
`jest.config.js` no recoge este spec (solo `tests/{unit,web,integration}/**/*.test.js`).

## Prueba de que puede fallar

Se invirtió el orden esperado (ascendente → descendente) solo en el test. La app mostró
`[4, 4.9, 4.9]` y la prueba falló en el paso de orden. Se revirtió y volvió a verde.

## NO VERIFICADO

- G5 (oferta con precio regular tachado), G8 (fecha en hora de Perú), G9 (`No actualizado hoy`),
  G10 (enlace `Ver en` con `target="_blank"`), G12/G13 (404 y error) y G16 (una sola petición):
  fuera de este flujo, y los datos reales de hoy no permiten forzarlos.
- La prueba usa la primera tarjeta; no fija nombres ni importes porque dependen de la base.

## Avisos para el LEAD y el DEV

- `.gitignore` (DEV) no ignora `tests/e2e/playwright-report/` ni `tests/e2e/test-results/`.
- `@playwright/test` ya figura en `package.json` como cambio sin commitear (DEV).
- Los localizadores usan rol y texto del contrato; para las filas dependen de que sigan siendo `listitem`.
