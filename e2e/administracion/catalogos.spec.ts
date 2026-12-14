import { expect, test } from '@playwright/test';
import { confirmar, iniciarSesion, menu } from '../entorno.js';

test('CA-CAT-01: el administrador crea una oficina con jefe, un usuario con su contraseña temporal y un tercero', async ({
  page,
}) => {
  const sufijo = `${Date.now() % 1_000_000}`;
  await page.goto('/');
  await iniciarSesion(page);

  await menu(page).getByRole('link', { name: 'Administración', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Oficinas', exact: true })).toBeVisible();

  // CA-CAT-01: toda oficina activa tiene jefe; el formulario lo exige.
  await page.getByLabel('Código de la oficina').fill(`E2E${sufijo}`);
  await page.getByLabel('Nombre de la oficina').fill('Oficina de prueba E2E');
  await page.getByLabel('Jefe de la oficina').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Crear oficina' }).click();
  await confirmar(page);
  await expect(page.locator('strong', { hasText: `E2E${sufijo}` })).toBeVisible();

  // CA-CAT-02: la contraseña temporal se muestra una sola vez.
  await page.getByRole('tab', { name: 'Usuarios' }).click();
  await page.getByLabel('Correo del usuario').fill(`e2e.${sufijo}@sgd.test`);
  await page.getByLabel('Nombre completo').fill('Persona de prueba E2E');
  await page.getByRole('button', { name: 'Crear usuario' }).click();
  await confirmar(page);
  await expect(page.getByText(/Contraseña temporal de Persona de prueba E2E/)).toBeVisible();
  await page.getByRole('button', { name: 'Ocultar la contraseña' }).click();
  await expect(page.getByText(/Contraseña temporal de/)).toHaveCount(0);
  await expect(page.locator('strong', { hasText: 'Persona de prueba E2E' })).toBeVisible();

  // CA-CAT-03: un tercero nuevo queda activo en la lista.
  await page.getByRole('tab', { name: 'Terceros' }).click();
  await page.getByLabel('Identificación', { exact: true }).fill(`E2E-${sufijo}`);
  await page.getByLabel('Razón social').fill('Proveedora de prueba E2E');
  await page.getByRole('button', { name: 'Crear tercero' }).click();
  await confirmar(page);
  await expect(page.locator('strong', { hasText: 'Proveedora de prueba E2E' })).toBeVisible();

  // La API admite pocos inicios de sesión por minuto: el flujo de tipos reutiliza esta sesión.
  await test.step('CA-TIP-01: el administrador crea un tipo de valor con un subtipo y un campo adicional sin cambiar código', async () => {
    const codigo = `E2E${sufijo}`;
    await menu(page).getByRole('link', { name: 'Tipos y campos', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Tipos de documento', exact: true }),
    ).toBeVisible();

    // CA-TIP-12: un tipo de valor declara su clase de valor.
    await page.getByLabel('Categoría').selectOption('VALOR');
    await page.getByLabel('Código del tipo').fill(codigo);
    await page.getByLabel('Nombre del tipo').fill('Tipo de prueba E2E');
    await page.getByLabel('Clase de valor').selectOption('COBRO');
    await page.getByRole('button', { name: 'Crear tipo' }).click();
    await confirmar(page);
    await expect(page.locator('strong', { hasText: codigo })).toBeVisible();
    await expect(page.getByRole('heading', { name: new RegExp(codigo) })).toBeVisible();

    // CA-TIP-03: los tipos de valor tienen subtipos.
    await page.getByLabel('Código del subtipo').fill('SERV');
    await page.getByLabel('Nombre del subtipo').fill('Servicios');
    await page.getByRole('button', { name: 'Crear subtipo' }).click();
    await confirmar(page);
    await expect(page.locator('strong', { hasText: 'SERV' })).toBeVisible();

    // CA-TIP-04: un campo adicional obligatorio.
    await page.getByLabel('Clave del campo').fill('numero_externo');
    await page.getByLabel('Etiqueta del campo').fill('N.º de oficio externo');
    await page.getByLabel('Obligatorio', { exact: true }).check();
    await page.getByRole('button', { name: 'Crear campo' }).click();
    await confirmar(page);
    await expect(page.locator('code', { hasText: 'numero_externo' })).toBeVisible();

    // CA-TIP-09: el campo se desactiva y sigue en la lista; no hay forma de eliminarlo.
    await page.getByRole('button', { name: /Desactivar el campo numero_externo/ }).click();
    await confirmar(page);
    await expect(page.getByText('inactivo')).toBeVisible();
    await expect(page.getByRole('button', { name: /Eliminar/ })).toHaveCount(0);

    // CA-EXT-01: una regla de extracción por etiqueta; se desactiva y sigue en la lista.
    await page.getByLabel('Campo de la regla').selectOption('descripcion');
    await page.getByLabel('Etiqueta que precede al valor').fill('Descripción:');
    await page.getByRole('button', { name: 'Crear regla' }).click();
    await confirmar(page);
    await expect(page.locator('code', { hasText: 'Descripción:' })).toBeVisible();
    await page.getByRole('button', { name: /Desactivar la regla de descripcion/ }).click();
    await confirmar(page);
    await expect(page.getByText('inactiva')).toBeVisible();
  });

  await test.step('CA-CFG-01: el administrador registra un feriado y un motivo y consulta los parámetros', async () => {
    await menu(page).getByRole('link', { name: 'Administración', exact: true }).click();
    await page.getByRole('tab', { name: 'Feriados' }).click();
    await page.getByLabel('Fecha del feriado').fill('2031-12-24');
    await page.getByLabel('Descripción del feriado').fill('Nochebuena E2E');
    await page.getByRole('button', { name: 'Crear feriado' }).click();
    await confirmar(page);
    await expect(page.locator('strong', { hasText: '2031-12-24' })).toBeVisible();

    await page.getByRole('tab', { name: 'Motivos' }).click();
    await page.getByLabel('Código del motivo').fill(`E2E${sufijo}`);
    await page.getByLabel('Descripción del motivo').fill('Motivo de prueba E2E');
    await page.getByRole('button', { name: 'Crear motivo' }).click();
    await confirmar(page);
    // El código del motivo y el de la oficina creada arriba son el mismo texto: se acota a su sección.
    await expect(
      page.getByRole('tabpanel').locator('strong', { hasText: `E2E${sufijo}` }),
    ).toBeVisible();

    await page.getByRole('tab', { name: 'Parámetros' }).click();
    await expect(page.locator('code', { hasText: 'plazo_oficina_dias' })).toBeVisible();
  });
});
