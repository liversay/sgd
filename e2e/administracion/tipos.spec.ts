import { expect, test } from '@playwright/test';
import { iniciarSesion } from '../entorno.js';

test('CA-TIP-01: el administrador crea un tipo de valor con un subtipo y un campo adicional sin cambiar código', async ({
  page,
}) => {
  const sufijo = `${Date.now() % 1_000_000}`;
  const codigo = `E2E${sufijo}`;
  await page.goto('/');
  await iniciarSesion(page);

  await page.getByRole('button', { name: 'Tipos y campos', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Tipos de documento', exact: true }),
  ).toBeVisible();

  // CA-TIP-12: un tipo de valor declara su clase de valor.
  await page.getByLabel('Categoría').selectOption('VALOR');
  await page.getByLabel('Código del tipo').fill(codigo);
  await page.getByLabel('Nombre del tipo').fill('Tipo de prueba E2E');
  await page.getByLabel('Clase de valor').selectOption('COBRO');
  await page.getByRole('button', { name: 'Crear tipo' }).click();
  await expect(page.locator('strong', { hasText: codigo })).toBeVisible();
  await expect(page.getByRole('heading', { name: new RegExp(codigo) })).toBeVisible();

  // CA-TIP-03: los tipos de valor tienen subtipos.
  await page.getByLabel('Código del subtipo').fill('SERV');
  await page.getByLabel('Nombre del subtipo').fill('Servicios');
  await page.getByRole('button', { name: 'Crear subtipo' }).click();
  await expect(page.locator('strong', { hasText: 'SERV' })).toBeVisible();

  // CA-TIP-04: un campo adicional obligatorio.
  await page.getByLabel('Clave del campo').fill('numero_externo');
  await page.getByLabel('Etiqueta del campo').fill('N.º de oficio externo');
  await page.getByLabel('Obligatorio', { exact: true }).check();
  await page.getByRole('button', { name: 'Crear campo' }).click();
  await expect(page.locator('code', { hasText: 'numero_externo' })).toBeVisible();

  // CA-TIP-09: el campo se desactiva y sigue en la lista; no hay forma de eliminarlo.
  await page.getByRole('button', { name: /Desactivar el campo numero_externo/ }).click();
  await expect(page.getByText('inactivo')).toBeVisible();
  await expect(page.getByRole('button', { name: /Eliminar/ })).toHaveCount(0);
});
