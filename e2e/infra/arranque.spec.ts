import { expect, test } from '@playwright/test';
import { sinFallasGraves } from '../accesibilidad.js';
import { compose, iniciarSesion } from '../entorno.js';

test('CA-INF-01: la SPA servida por api inicia sesión, la API responde a la salud y no hay volumen de PDF', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const violaciones: string[] = [];
    Object.assign(window, { violaciones });
    document.addEventListener('securitypolicyviolation', (evento) =>
      violaciones.push(`${evento.violatedDirective} ${evento.blockedURI}`),
    );
  });

  const respuesta = await page.goto('/');
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  await sinFallasGraves(page, 'el inicio de sesión');
  await iniciarSesion(page);

  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
  const salud = await page.request.get('/api/v1/salud');
  expect(salud.ok()).toBe(true);
  // Sin la cabecera, la ausencia de violaciones no probaría nada.
  expect(respuesta?.headers()['content-security-policy']).toContain("script-src 'self';");
  expect(await page.evaluate('window.violaciones')).toEqual([]);

  expect(compose('ps', '--services', '--status', 'running')).toEqual(['api', 'db']);
  expect(compose('config', '--volumes')).toEqual(['pgdata']);
});
