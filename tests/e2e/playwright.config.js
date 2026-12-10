'use strict';

/**
 * Configuración de Playwright para las pruebas E2E de caja negra (dueño: TESTER).
 *
 * La app ya debe estar corriendo (web en BASE_URL, por defecto http://localhost:5173, y su API):
 * no se levanta ningún servidor desde aquí.
 *
 *   npx playwright test --config tests/e2e/playwright.config.js
 *   npx playwright show-report tests/e2e/playwright-report
 */
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: '**/*.spec.js',
  outputDir: `${__dirname}/test-results`,
  // Contra una API remota algunas conexiones TCP esperan ~10 s (red local): los plazos se suben
  // con E2E_TIMEOUT_MS / E2E_EXPECT_TIMEOUT_MS y los reintentos con E2E_RETRIES.
  timeout: Number(process.env.E2E_TIMEOUT_MS) || 30000,
  expect: { timeout: Number(process.env.E2E_EXPECT_TIMEOUT_MS) || 5000 },
  fullyParallel: false,
  retries: Number(process.env.E2E_RETRIES) || 0,
  reporter: [['list'], ['html', { outputFolder: `${__dirname}/playwright-report`, open: 'never' }]],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:5173',
    trace: 'on',
    video: 'on',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
