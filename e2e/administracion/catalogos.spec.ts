import { expect, test } from '@playwright/test';
import { iniciarSesion } from '../entorno.js';

test('CA-CAT-01: el administrador crea una oficina con jefe, un usuario con su contraseña temporal y un tercero', async ({
  page,
}) => {
  const sufijo = `${Date.now() % 1_000_000}`;
  await page.goto('/');
  await iniciarSesion(page);

  await page.getByRole('button', { name: 'Administración', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Oficinas', exact: true })).toBeVisible();

  // CA-CAT-01: toda oficina activa tiene jefe; el formulario lo exige.
  await page.getByLabel('Código de la oficina').fill(`E2E${sufijo}`);
  await page.getByLabel('Nombre de la oficina').fill('Oficina de prueba E2E');
  await page.getByLabel('Jefe de la oficina').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Crear oficina' }).click();
  await expect(page.locator('strong', { hasText: `E2E${sufijo}` })).toBeVisible();

  // CA-CAT-02: la contraseña temporal se muestra una sola vez.
  await page.getByLabel('Correo del usuario').fill(`e2e.${sufijo}@sgd.test`);
  await page.getByLabel('Nombre completo').fill('Persona de prueba E2E');
  await page.getByRole('button', { name: 'Crear usuario' }).click();
  await expect(page.getByText(/Contraseña temporal de Persona de prueba E2E/)).toBeVisible();
  await page.getByRole('button', { name: 'Ocultar la contraseña' }).click();
  await expect(page.getByText(/Contraseña temporal de/)).toHaveCount(0);
  await expect(page.locator('strong', { hasText: 'Persona de prueba E2E' })).toBeVisible();

  // CA-CAT-03: un tercero nuevo queda activo en la lista.
  await page.getByLabel('Identificación', { exact: true }).fill(`E2E-${sufijo}`);
  await page.getByLabel('Razón social').fill('Proveedora de prueba E2E');
  await page.getByRole('button', { name: 'Crear tercero' }).click();
  await expect(page.locator('strong', { hasText: 'Proveedora de prueba E2E' })).toBeVisible();
});
