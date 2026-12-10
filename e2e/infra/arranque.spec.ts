import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { expect, test } from '@playwright/test';

// `docker compose` lee estas variables; con otras definidas se comprueba otro entorno levantado.
const compose = (...argumentos: string[]) =>
  execFileSync('docker', ['compose', ...argumentos], {
    encoding: 'utf8',
    env: {
      COMPOSE_FILE: 'docker-compose.yml:docker-compose.test.yml',
      COMPOSE_ENV_FILES: '.env.test',
      ...process.env,
    },
  })
    .split('\n')
    .filter(Boolean)
    .sort();

// El administrador ficticio que crea el seed al arrancar el contenedor.
const { ADMIN_EMAIL, ADMIN_PASSWORD } = parseEnv(readFileSync('.env.test', 'utf8'));

test('CA-INF-01: la SPA servida por api muestra la base conectada y no hay volumen de PDF', async ({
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
  await page.getByLabel('Correo electrónico').fill(ADMIN_EMAIL!);
  await page.getByLabel('Contraseña').fill(ADMIN_PASSWORD!);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();

  await expect(page.getByText('Base de datos: conectada')).toBeVisible();
  // Sin la cabecera, la ausencia de violaciones no probaría nada.
  expect(respuesta?.headers()['content-security-policy']).toContain("script-src 'self';");
  expect(await page.evaluate('window.violaciones')).toEqual([]);

  expect(compose('ps', '--services', '--status', 'running')).toEqual(['api', 'db']);
  expect(compose('config', '--volumes')).toEqual(['pgdata']);
});
