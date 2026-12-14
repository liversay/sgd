import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import type { Page } from '@playwright/test';

// `docker compose` lee estas variables; con otras definidas se comprueba otro entorno levantado.
export const compose = (...argumentos: string[]) =>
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

/** Llena y envía el formulario. Ojo: la API admite 5 inicios de sesión por minuto e IP. */
export async function iniciarSesion(page: Page, password = ADMIN_PASSWORD!) {
  await page.getByLabel('Correo electrónico').fill(ADMIN_EMAIL!);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

/** La navegación principal de la cabecera (el inicio repite las secciones como enlaces). */
export const menu = (page: Page) => page.getByRole('navigation', { name: 'Secciones' });

/** Confirma el diálogo que abre toda acción que cambia datos (el botón que confirma es el último). */
export const confirmar = (page: Page) =>
  page.getByRole('alertdialog').getByRole('button').last().click();
