import { expect, type Page } from '@playwright/test';
import { confirmar, menu } from '../entorno.js';

/**
 * Llama a la API con la sesión del navegador; `Origin` es lo que exige la protección CSRF.
 * `version` es el `actualizadoEn` del registro que se edita: los `PUT` y `PATCH` exigen `If-Match`.
 */
async function api<T>(
  page: Page,
  metodo: 'get' | 'post' | 'put' | 'patch',
  ruta: string,
  data?: unknown,
  version?: string,
) {
  const origen = new URL(page.url()).origin;
  const r = await page.request[metodo](`/api/v1${ruta}`, {
    headers: {
      Origin: origen,
      ...(version && { 'If-Match': `W/"${new Date(version).getTime()}"` }),
    },
    ...(data !== undefined && { data }),
  });
  expect(r.ok(), `${metodo} ${ruta}: ${r.status()} ${await r.text()}`).toBeTruthy();
  return r.status() === 204 ? (undefined as T) : ((await r.json()) as { datos: T }).datos;
}

/** Deja una oficina, un rol con los permisos del recorrido, un tipo con flujo y un motivo. */
async function preparar(page: Page, sufijo: string) {
  const yo = await api<{ id: string; roles: { id: string }[] }>(page, 'get', '/sesion');
  const rol = await api<{ id: string }>(page, 'post', '/roles', {
    codigo: `REC${sufijo}`,
    nombre: 'Recorrido E2E',
  });
  const permisos = [
    ['REGISTRO', 'VER'],
    ['REGISTRO', 'CREAR'],
    ['REGISTRO', 'EDITAR'],
    ['TRAMITACION', 'VER'],
    ['TRAMITACION', 'APROBAR'],
    ['TRAMITACION', 'DEVOLVER'],
    ['TRAMITACION', 'REENVIAR'],
    ['SEGUIMIENTO', 'VER'],
    ['SIG', 'VER'],
    ['SIG', 'EXPORTAR'],
    ['EXPEDIENTES', 'VER'],
    ['EXPEDIENTES', 'CREAR'],
    ['EXPEDIENTES', 'EDITAR'],
    ['AUDITORIA', 'VER'],
    ['AUDITORIA', 'VERIFICAR'],
    ['AUDITORIA', 'EXPORTAR'],
  ].map(([modulo, accion]) => ({ modulo, accion, alcanceOficina: 'TODAS' }));
  const versionDe = async (ruta: string, id?: string) => {
    const datos = await api<{ id: string; actualizadoEn: string }[] | { actualizadoEn: string }>(
      page,
      'get',
      ruta,
    );
    return Array.isArray(datos)
      ? datos.find((d) => d.id === id)!.actualizadoEn
      : datos.actualizadoEn;
  };
  await api(
    page,
    'put',
    `/roles/${rol.id}/permisos`,
    { permisos },
    await versionDe('/roles', rol.id),
  );
  await api(
    page,
    'put',
    `/usuarios/${yo.id}/roles`,
    { rolIds: [...yo.roles.map((r) => r.id), rol.id] },
    await versionDe(`/usuarios/${yo.id}`),
  );
  const area = await api<{ id: string }>(page, 'post', '/areas', {
    codigo: `R${sufijo}`,
    nombre: 'Oficina del recorrido',
    jefeUsuarioId: yo.id,
  });
  await api(
    page,
    'patch',
    `/usuarios/${yo.id}`,
    { areaId: area.id },
    await versionDe(`/usuarios/${yo.id}`),
  );
  const tipo = await api<{ id: string }>(page, 'post', '/tipos-documento', {
    categoria: 'ADMINISTRATIVO',
    codigo: `REC${sufijo}`,
    nombre: 'Memorando del recorrido',
    confidencialPorDefecto: false,
  });
  await api(page, 'post', `/tipos-documento/${tipo.id}/flujos`, {
    etapas: [
      {
        orden: 1,
        nombre: 'Revisión',
        areaId: area.id,
        rolId: rol.id,
        requiereComentario: false,
        camposRequeridos: [],
        esAdicional: false,
      },
    ],
    umbrales: [],
  });
  await api(page, 'post', '/motivos', {
    tipo: 'DEVOLUCION',
    codigo: `REC${sufijo}`,
    descripcion: `Falta información ${sufijo}`,
  });
  return { tipoId: tipo.id };
}

/**
 * El recorrido de un documento desde la web. Usa la sesión ya abierta del administrador:
 * la API admite 5 inicios de sesión por minuto y la suite no puede gastar uno más.
 */
export async function recorrerUnDocumento(page: Page): Promise<string> {
  const sufijo = `${Date.now() % 1_000_000}`;
  const { tipoId } = await preparar(page, sufijo);
  await page.reload();

  await menu(page).getByRole('link', { name: 'Registro', exact: true }).click();
  await page.getByLabel('Tipo', { exact: true }).selectOption(tipoId);
  await page.getByLabel('De', { exact: true }).fill('Dirección');
  await page.getByLabel('Para', { exact: true }).fill('Asesoría Legal');
  await page.getByLabel('Asunto', { exact: true }).fill(`Asunto inicial ${sufijo}`);
  await page.getByLabel('Descripción', { exact: true }).fill('Detalle del recorrido');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await confirmar(page);
  const creado = page.getByRole('status').filter({ hasText: 'Su trámite ya empezó' });
  await expect(creado).toBeVisible();
  const numero = (await creado.locator('strong').innerText()).trim();

  const abrir = () => page.getByRole('button', { name: `Abrir ${numero}` }).click();
  await menu(page).getByRole('link', { name: 'Bandeja', exact: true }).click();
  await abrir();
  await page.getByRole('button', { name: 'Devolver', exact: true }).click();
  await page.getByLabel('Destino de la devolución').selectOption('origen');
  await page.getByLabel('Motivo').selectOption({ label: `Falta información ${sufijo}` });
  await page.getByLabel('Comentario').fill('Corrija el asunto del documento');
  await page.getByRole('button', { name: 'Devolver', exact: true }).click();
  await confirmar(page);
  await expect(page.getByText(`Se devolvió ${numero}.`)).toBeVisible();

  await page.getByRole('button', { name: 'Devueltos a mi oficina' }).click();
  await abrir();
  await page.getByRole('button', { name: 'Corregir datos' }).click();
  await page.getByLabel('Asunto', { exact: true }).fill(`Asunto corregido ${sufijo}`);
  await page.getByRole('button', { name: 'Guardar correcciones' }).click();
  await confirmar(page);
  await expect(page.getByText(`Se guardaron las correcciones de ${numero}.`)).toBeVisible();
  await page.getByRole('button', { name: 'Reenviar', exact: true }).click();
  await page.getByLabel('Comentario').fill('Asunto corregido, se reenvía el documento');
  await page.getByRole('button', { name: 'Reenviar', exact: true }).click();
  await confirmar(page);
  await expect(page.getByText(`Se reenvió ${numero}.`)).toBeVisible();

  await page.getByRole('button', { name: 'Pendientes' }).click();
  await abrir();
  await page.getByRole('button', { name: 'Aprobar', exact: true }).click();
  await page.getByLabel('Comentario').fill('Conforme con el documento corregido');
  await page.getByRole('button', { name: 'Aprobar', exact: true }).click();
  await confirmar(page);
  await expect(page.getByText(`Se aprobó ${numero}.`)).toBeVisible();

  await menu(page).getByRole('link', { name: 'Consulta', exact: true }).click();
  await page.getByLabel('Número', { exact: true }).fill(numero);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByRole('cell', { name: `Asunto corregido ${sufijo}` })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Finalizado' })).toBeVisible();
  await page.getByRole('button', { name: `Ver seguimiento de ${numero}` }).click();
  const linea = page.getByRole('list', { name: 'Línea de tiempo' });
  for (const paso of ['Registrado', 'Devuelto', 'Reenviado', 'Aprobado']) {
    await expect(linea.getByText(paso).first()).toBeVisible();
  }
  return numero;
}
