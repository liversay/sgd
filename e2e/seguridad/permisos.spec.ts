import { expect, test } from '@playwright/test';
import { revisarAccesibilidad } from '../accesibilidad.js';
import { confirmar, iniciarSesion, menu } from '../entorno.js';
import {
  recorrerExpedientes,
  revisarAuditoria,
  revisarIndicadores,
} from '../tramitacion/modulos.js';
import { recorrerUnDocumento } from '../tramitacion/recorrido.js';

test('CA-RBAC-01: el administrador crea un rol y le otorga un permiso desde la pantalla de Seguridad', async ({
  page,
}) => {
  const codigo = `E2E${Date.now() % 1_000_000}`;
  await page.goto('/');
  await iniciarSesion(page);

  await menu(page).getByRole('link', { name: 'Seguridad', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Roles', exact: true })).toBeVisible();
  await expect(page.getByText('ADMIN', { exact: true }).first()).toBeVisible();

  await page.getByRole('tab', { name: 'Nuevo rol' }).click();
  await page.getByLabel('Código del rol').fill(codigo);
  await page.getByLabel('Nombre del rol').fill('Rol de prueba E2E');
  await page.getByRole('button', { name: 'Crear rol' }).click();
  await confirmar(page);
  await page.getByRole('tab', { name: 'Roles', exact: true }).click();
  await expect(page.locator('strong', { hasText: codigo })).toBeVisible();

  await page.getByRole('tab', { name: 'Permisos por rol' }).click();
  await page
    .getByLabel('Rol', { exact: true })
    .selectOption({ label: `${codigo} · Rol de prueba E2E` });
  await page.getByLabel('Módulo').selectOption('EXPEDIENTES');
  await page.getByLabel('Acción').selectOption('VER');
  await page.getByRole('button', { name: 'Añadir' }).click();
  await page.getByRole('button', { name: 'Guardar permisos' }).click();
  await confirmar(page);
  await expect(page.getByText('Permisos guardados.')).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Expedientes · Ver' })).toBeVisible();

  let numero = '';
  await test.step('TEC: un documento se registra, se devuelve, se corrige, se reenvía y finaliza desde la web', async () => {
    numero = await recorrerUnDocumento(page);
  });
  // Estos pasos usan el mismo documento y la misma sesión (5 inicios de sesión por minuto).
  await test.step('TEC: los indicadores muestran cifras, gráficos y se exportan', async () => {
    await revisarIndicadores(page);
  });
  await test.step('TEC: se crea un expediente, se vincula un documento y se desvincula', async () => {
    await recorrerExpedientes(page, numero);
  });
  await test.step('TEC: la auditoría encuentra los eventos del documento y verifica la cadena', async () => {
    await revisarAuditoria(page, numero);
  });
  await test.step('TEC: ninguna sección tiene fallas de accesibilidad graves o críticas (axe)', async () => {
    await revisarAccesibilidad(page);
  });
});
