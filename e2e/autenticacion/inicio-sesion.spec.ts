import { expect, test } from '@playwright/test';
import { compose, iniciarSesion } from '../entorno.js';

test('CA-AUT-02: una contraseña incorrecta muestra el mensaje genérico y no abre sesión', async ({
  page,
}) => {
  await page.goto('/');
  await iniciarSesion(page, 'contraseña-incorrecta');

  await expect(page.getByRole('alert')).toHaveText('Credenciales inválidas o cuenta bloqueada');
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  expect(await page.context().cookies()).toEqual([]);
  expect((await page.request.get('/api/v1/sesion')).status()).toBe(401);
});

test('CA-AUT-03: sin sesión, la API responde 401 y no entrega datos', async ({ request }) => {
  const respuesta = await request.get('/api/v1/documentos');

  expect(respuesta.status()).toBe(401);
  expect(await respuesta.json()).toEqual({
    error: {
      codigo: 'NO_AUTENTICADO',
      mensaje: expect.any(String),
      traceId: expect.any(String),
    },
  });
});

test('CA-AUT-04: tras cerrar sesión, la cookie anterior recibe 401', async ({
  page,
  playwright,
  baseURL,
}) => {
  await page.goto('/');
  await iniciarSesion(page);
  const cerrar = page.getByRole('button', { name: 'Cerrar sesión' });
  await expect(cerrar).toBeVisible();

  // Un cliente aparte con una copia de la cookie: el navegador la borra al cerrar sesión.
  const cookies = await page.context().cookies();
  const copia = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join('; ') },
  });
  expect((await copia.get('/api/v1/sesion')).status()).toBe(200);

  await cerrar.click();
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();

  expect((await copia.get('/api/v1/sesion')).status()).toBe(401);
  await copia.dispose();
});

/** Cuántas filas hay en `user` y en `usuario`, leídas en la base del Compose. */
/** Cuántas cuentas hay con ese correo: otras pruebas crean usuarios a la vez y no cuentan aquí. */
const cuentasDe = (correo: string) =>
  compose(
    'exec',
    '-T',
    'db',
    'psql',
    '-U',
    'postgres',
    '-d',
    'sgd',
    '-tAc',
    `select (select count(*) from "user" where email = '${correo}'), (select count(*) from usuario u join "user" c on c.id = u.id where c.email = '${correo}')`,
  );

test('CA-AUT-06: nadie puede crear su cuenta y la pantalla no lo ofrece', async ({
  page,
  baseURL,
}) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(page.getByText(/crear cuenta|registr/i)).toHaveCount(0);

  const antes = cuentasDe('nueva@sgd.test');
  // Con el origen de confianza: sin él respondería el CSRF (403) y no la ruta de alta.
  const respuesta = await page.request.post('/api/auth/sign-up/email', {
    headers: { Origin: new URL(baseURL!).origin },
    data: { email: 'nueva@sgd.test', password: 'contraseña-nueva-de-prueba', name: 'Nueva' },
  });

  expect(respuesta.status()).toBe(404);
  expect(cuentasDe('nueva@sgd.test')).toEqual(antes);
});
