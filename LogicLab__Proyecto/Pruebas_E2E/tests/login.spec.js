// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('Inicio de sesión', () => {

  // E2E-01: con credenciales incorrectas el sistema niega el acceso
  test('E2E-01 rechaza credenciales incorrectas', async ({ page }) => {
    await page.goto('/login');

    // El sistema muestra el error en una alerta del navegador:
    // hay que empezar a esperarla ANTES de hacer clic
    const alerta = page.waitForEvent('dialog');

    await page.getByPlaceholder('Nombre de usuario').fill('noexiste@logiclab.test');
    await page.getByPlaceholder('Contraseña').fill('ClaveFalsa1');
    await page.getByRole('button', { name: 'Ingresar' }).click();

    const dialogo = await alerta;
    expect(dialogo.message()).toContain('incorrectos');
    await dialogo.accept();

    // Sigue en la página de login: no entró a ningún panel
    await expect(page).toHaveURL(/\/login$/);
  });

  // E2E-02: sin sesión no se puede entrar a los paneles escribiendo la dirección
  for (const ruta of ['/admin', '/cocinero']) {
    test(`E2E-02 sin sesión, ${ruta} redirige al login`, async ({ page }) => {
      await page.goto(ruta);
      await expect(page).toHaveURL(/\/login$/);
    });
  }

});