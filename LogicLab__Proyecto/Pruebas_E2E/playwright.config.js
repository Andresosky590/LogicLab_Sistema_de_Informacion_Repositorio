// @ts-check
const { defineConfig, devices } = require('@playwright/test');

// Configuración de las pruebas E2E de LogicLab.
// Las pruebas corren contra el servidor de respaldo de Azure.
module.exports = defineConfig({
  testDir: './tests',
  timeout: 30000,
  expect: { timeout: 5000 },

  // Una prueba a la vez: comparten la misma base de datos del servidor
  fullyParallel: false,
  workers: 1,

  // Sin reintentos: el login bloquea la cuenta tras varios intentos fallidos
  retries: 0,

  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: 'http://158.23.60.61',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    locale: 'es-CO',
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});