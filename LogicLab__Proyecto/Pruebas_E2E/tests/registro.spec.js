// @ts-check
const { test, expect } = require('@playwright/test');

// Datos válidos de partida; cada prueba cambia solo el campo que quiere romper.
// Usa el dominio ficticio logiclab.test. Como la validación falla, nada se guarda.
const DATOS_VALIDOS = {
  nombre: 'Sofia',
  apellido: 'Prueba',
  correo: 'e2e.prueba@logiclab.test',
  documento: 'E2E000001',
  password: 'Clave123',
  confirmacion: 'Clave123',
};

/**
 * Llena el formulario con los datos recibidos y pulsa "Enviar solicitud"
 * @param {import('@playwright/test').Page} page
 * @param {Partial<typeof DATOS_VALIDOS>} cambios
 */
async function enviarSolicitud(page, cambios = {}) {
  const d = { ...DATOS_VALIDOS, ...cambios };
  await page.goto('/solicitar-registro');
  await page.getByRole('textbox', { name: 'Nombre' }).fill(d.nombre);
  await page.getByRole('textbox', { name: 'Apellido' }).fill(d.apellido);
  await page.getByRole('textbox', { name: 'Correo' }).fill(d.correo);
  await page.getByRole('combobox').first().selectOption('1');   // Cédula de ciudadanía
  await page.getByRole('textbox', { name: 'Número de documento' }).fill(d.documento);
  await page.getByRole('combobox').nth(1).selectOption('2');    // Cocinero
  await page.getByRole('textbox', { name: 'Contraseña (mínimo 6' }).fill(d.password);
  await page.getByRole('textbox', { name: 'Confirmar contraseña' }).fill(d.confirmacion);
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
}

test.describe('Solicitud de registro', () => {

  test('E2E-03 rechaza una contraseña de menos de 6 caracteres', async ({ page }) => {
    await enviarSolicitud(page, { password: '12345', confirmacion: '12345' });
    await expect(page.getByText('La contraseña debe tener al menos 6 caracteres')).toBeVisible();
    await expect(page).toHaveURL(/\/solicitar-registro$/);
  });

  test('E2E-04 rechaza contraseñas que no coinciden', async ({ page }) => {
    await enviarSolicitud(page, { password: 'Clave123', confirmacion: 'Clave124' });
    await expect(page.getByText('Las contraseñas no coinciden')).toBeVisible();
    await expect(page).toHaveURL(/\/solicitar-registro$/);
  });

  test('E2E-05 rechaza un correo con formato inválido', async ({ page }) => {
    await enviarSolicitud(page, { correo: 'laura@correo' });
    await expect(page.getByText('El correo no tiene un formato válido')).toBeVisible();
  });

  test('E2E-06 rechaza un documento con puntos', async ({ page }) => {
    await enviarSolicitud(page, { documento: '10.234.567' });
    await expect(page.getByText('El documento debe tener entre 5 y 20')).toBeVisible();
  });

});