import { expect, type Page } from '@playwright/test';
import { confirmar, menu } from '../entorno.js';

const ir = (page: Page, seccion: string) =>
  menu(page).getByRole('link', { name: seccion, exact: true }).click();

export async function revisarIndicadores(page: Page) {
  await ir(page, 'Indicadores');
  await expect(page.getByText('Documentos registrados', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Volumen', exact: true }).click();
  await expect(
    page.getByRole('figure', { name: 'Documentos registrados y finalizados' }),
  ).toBeVisible();
  await expect(page.getByRole('figure', { name: 'Composición por tipo y estado' })).toBeVisible();

  // El recorrido dejó una devolución: aparece en el Pareto de motivos.
  await page.getByRole('button', { name: 'Devoluciones y rechazos' }).click();
  await expect(
    page.getByRole('figure', { name: 'Motivos de devolución y de rechazo (Pareto)' }),
  ).toBeVisible();

  const csv = await page.request.get('/api/v1/sig/indicadores/exportar?indicador=volumen');
  expect(csv.status()).toBe(200);
  expect(csv.headers()['content-type']).toContain('text/csv');
}

export async function recorrerExpedientes(page: Page, numero: string) {
  const titulo = `Expediente E2E ${numero}`;
  await ir(page, 'Expedientes');
  await page.getByLabel('Título', { exact: true }).fill(titulo);
  await page.getByRole('button', { name: 'Crear expediente' }).click();
  await confirmar(page);
  const detalle = page.getByRole('region', { name: /^Expediente EXP-/ });
  await expect(detalle).toBeVisible();

  await detalle.getByLabel('Número del documento').fill(numero);
  await detalle.getByRole('button', { name: 'Buscar', exact: true }).click();
  await detalle.getByRole('button', { name: `Vincular ${numero}` }).click();
  await confirmar(page);
  await expect(detalle.getByRole('cell', { name: numero, exact: true })).toBeVisible();

  await detalle.getByRole('button', { name: `Desvincular ${numero}` }).click();
  await confirmar(page);
  await expect(detalle.getByText('Desvinculado', { exact: true })).toBeVisible();
}

export async function revisarAuditoria(page: Page, numero: string) {
  await ir(page, 'Auditoría');
  await page.getByLabel('Número de documento').fill(numero);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  const eventos = page.getByRole('region', { name: 'Eventos de la bitácora' });
  await expect(eventos.getByRole('cell', { name: numero, exact: true }).first()).toBeVisible();
  await eventos
    .getByRole('button', { name: /Detalle del evento/ })
    .first()
    .click();
  await expect(page.getByText(/^Hash: /)).toBeVisible();

  await page.getByRole('button', { name: 'Verificar integridad' }).click();
  await confirmar(page);
  await expect(page.getByText('Cadena íntegra', { exact: true })).toBeVisible();
}
