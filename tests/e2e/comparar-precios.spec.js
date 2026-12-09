'use strict';

/**
 * E2E de caja negra: buscar "leche condensada" (HU-03), abrir un producto y ver sus precios por
 * comercio del más barato al más caro (HU-04).
 *
 * Contra: CONTRATO-HU-03 v3.1 (J1, J3, J5, J6, J12) y CONTRATO-HU-04 v2 (G1, G3, G4, G7, G11, G15, B4).
 * Es solo lectura (dos GET): se puede repetir. Usa los datos reales de la base, por eso no fija
 * nombres ni importes: verifica la forma y el orden.
 */
const { test, expect } = require('@playwright/test');

const TERMINO = 'leche condensada';
const PRECIO = /S\/ (\d+\.\d{2})/;

test('buscar "leche condensada", abrir un producto y comparar sus precios', async ({ page }) => {
  await test.step('Dado que abro /buscar sin parámetros', async () => {
    await page.goto('/buscar');
    // J1: estado inicial
    await expect(
      page.getByText('Escribe un producto, marca o categoría para buscar.'),
    ).toBeVisible();
  });

  await test.step('Cuando escribo "leche condensada" y pulso Buscar', async () => {
    await page.getByRole('searchbox', { name: 'Producto, marca o categoría' }).fill(TERMINO);
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    // J3 y J12: la búsqueda queda en la URL
    await expect(page).toHaveURL(/[?&]q=leche(\+|%20)condensada/);
  });

  await test.step('Entonces veo los productos encontrados', async () => {
    // J5 y J6: total con el término entre « »
    await expect(
      page.getByText(/^\d+ productos? encontrados? para «leche condensada»$/),
    ).toBeVisible();
  });

  await test.step('Cuando pulso "Comparar precios" en la primera tarjeta', async () => {
    await page.getByRole('article').first().getByRole('link', { name: 'Comparar precios' }).click();
    // G1: la tarjeta lleva a /productos/<id>
    await expect(page).toHaveURL(/\/productos\/\d+$/);
  });

  const filas = page.getByRole('main').getByRole('listitem');

  await test.step('Entonces veo el encabezado del producto', async () => {
    // G3: enlace de vuelta a la búsqueda
    await expect(page.getByRole('link', { name: 'Volver a la búsqueda' })).toBeVisible();
  });

  await test.step('Entonces veo una fila por comercio con su precio en soles', async () => {
    await filas.first().waitFor();
    const textos = await filas.allInnerTexts();
    // G4 y G15: cada fila trae "S/ <2 decimales>"
    expect(textos.length > 0 && textos.every((t) => PRECIO.test(t))).toBe(true);
  });

  await test.step('Entonces los precios van del más barato al más caro', async () => {
    const precios = [];
    for (const fila of await filas.all()) {
      let texto = await fila.innerText();
      // El regular tachado (<del>) no es el precio para comparar: se descarta.
      for (const tachado of await fila.locator('del').allInnerTexts()) {
        texto = texto.replace(tachado, '');
      }
      precios.push(Number(texto.match(PRECIO)[1]));
    }
    // B4 y G4: orden ascendente por precio para comparar
    expect(precios).toEqual([...precios].sort((a, b) => a - b));
  });

  await test.step('Entonces el comercio más barato queda destacado', async () => {
    if ((await filas.count()) > 1) {
      // G7: insignia y clase del más barato
      await expect(page.locator('.precio--mas-barato').first()).toContainText('Más barato');
    } else {
      // G11: un solo comercio, sin insignia y con aviso
      await expect(
        page.getByText(
          'Este producto solo está en un comercio: no hay otros comercios para comparar.',
        ),
      ).toBeVisible();
    }
  });
});
