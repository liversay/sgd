import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaAdministracion } from './PantallaAdministracion';

const permiso = (
  modulo: PermisoEfectivo['modulo'],
  accion: PermisoEfectivo['accion'],
  categoria: PermisoEfectivo['categoria'] = null,
): PermisoEfectivo => ({
  modulo,
  accion,
  categoria,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
});
const TODOS = [
  permiso('ADMINISTRACION', 'VER'),
  permiso('ADMINISTRACION', 'CREAR'),
  permiso('ADMINISTRACION', 'CREAR', 'VALOR'),
  permiso('ADMINISTRACION', 'EDITAR'),
  permiso('ADMINISTRACION', 'CONFIGURAR'),
  permiso('SEGURIDAD', 'VER'),
  permiso('SEGURIDAD', 'CREAR'),
  permiso('SEGURIDAD', 'EDITAR'),
];

const ROL = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0010',
  codigo: 'REGISTRADOR',
  nombre: 'Registrador',
  activo: true,
};
const LUIS = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0020',
  correo: 'luis@sgd.test',
  nombreCompleto: 'Luis Gómez',
  cargo: null,
  areaId: null,
  activo: true,
  debeCambiarContrasena: false,
  intentosFallidos: 5,
  bloqueadoHasta: '2999-01-01T00:00:00.000Z',
  rolIds: [ROL.id],
};
const AREA = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0030',
  codigo: 'LEG',
  nombre: 'Legal',
  areaPadreId: null,
  jefeUsuarioId: LUIS.id,
  activo: true,
};
const TERCERO = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0040',
  tipoIdentificacion: 'RUC',
  identificacion: '8-123-45',
  razonSocial: 'Ferretería Central',
  correo: null,
  telefono: null,
  activo: true,
};

const FERIADO = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0050',
  fecha: '2026-12-08',
  descripcion: 'Día de la Madre',
  activo: true,
  actualizadoEn: '2026-12-14T15:00:00.123Z',
};
const MOTIVO = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0060',
  tipo: 'RECHAZO',
  codigo: 'NO_CORRESPONDE',
  descripcion: 'No corresponde al área',
  activo: true,
};
const PARAMETRO = {
  clave: 'semaforo_porcentaje_aviso',
  valor: 75,
  descripcion: 'Porcentaje de aviso',
  actualizadoEn: '2026-12-13T00:00:00.000Z',
  actualizadoPor: null,
};
const ZONA = { ...PARAMETRO, clave: 'zona_horaria', valor: 'America/Panama', descripcion: 'Zona' };

function servir(permisos: PermisoEfectivo[]) {
  responderSesion(() => HttpResponse.json({ datos: { ...perfil, permisos } }));
  const enviados: { metodo: string; ruta: string; cuerpo: unknown }[] = [];
  const registrar = async (request: Request) => {
    const texto = await request.text();
    enviados.push({
      metodo: request.method,
      ruta: new URL(request.url).pathname,
      cuerpo: texto ? JSON.parse(texto) : undefined,
    });
  };
  servidor.use(
    http.get('*/api/v1/areas', () => HttpResponse.json({ datos: [AREA] })),
    http.get('*/api/v1/usuarios', () => HttpResponse.json({ datos: [LUIS] })),
    http.get('*/api/v1/roles', () => HttpResponse.json({ datos: [ROL] })),
    http.get('*/api/v1/terceros', () => HttpResponse.json({ datos: [TERCERO] })),
    http.get('*/api/v1/feriados', () => HttpResponse.json({ datos: [FERIADO] })),
    http.get('*/api/v1/motivos', () => HttpResponse.json({ datos: [MOTIVO] })),
    http.get('*/api/v1/parametros', () => HttpResponse.json({ datos: [ZONA, PARAMETRO] })),
    http.post('*/api/v1/feriados', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: FERIADO }, { status: 201 });
    }),
    http.patch('*/api/v1/feriados/:id', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: FERIADO });
    }),
    http.post('*/api/v1/motivos', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: MOTIVO }, { status: 201 });
    }),
    http.patch('*/api/v1/motivos/:id', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: MOTIVO });
    }),
    http.patch('*/api/v1/parametros/:clave', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: PARAMETRO });
    }),
    http.post('*/api/v1/areas', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: AREA }, { status: 201 });
    }),
    http.patch('*/api/v1/areas/:id', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: AREA });
    }),
    http.post('*/api/v1/usuarios', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json(
        { datos: { usuario: LUIS, contrasenaTemporal: 'Temporal-Abc-123' } },
        { status: 201 },
      );
    }),
    http.post('*/api/v1/usuarios/:id/desbloquear', async ({ request }) => {
      await registrar(request);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post('*/api/v1/usuarios/:id/restablecer-contrasena', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: { contrasenaTemporal: 'Otra-Temporal-456' } });
    }),
    http.post('*/api/v1/terceros', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: TERCERO }, { status: 201 });
    }),
  );
  return enviados;
}

const pestana = async (nombre: string) =>
  fireEvent.click(await screen.findByRole('tab', { name: nombre }));

describe('PantallaAdministracion (docs/05 §5.13 a §5.15)', () => {
  it('BR-61: sin ADMINISTRACION · VER ni SEGURIDAD · VER avisa que no hay acceso', async () => {
    servir([]);
    montar(<PantallaAdministracion />);
    expect(await screen.findByText(/Sin acceso/)).toBeTruthy();
  });

  it('BR-42: lista las oficinas con su jefe y crea una con jefe obligatorio', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaAdministracion />);
    expect(await screen.findByText('LEG', { selector: 'strong' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Luis Gómez' })).toBeTruthy();

    fireEvent.change(await screen.findByLabelText('Código de la oficina'), {
      target: { value: 'FIN' },
    });
    fireEvent.change(screen.getByLabelText('Nombre de la oficina'), {
      target: { value: 'Finanzas' },
    });
    fireEvent.change(screen.getByLabelText('Jefe de la oficina'), { target: { value: LUIS.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear oficina' }));
    await confirmarDialogo();

    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'POST',
        ruta: '/api/v1/areas',
        cuerpo: { codigo: 'FIN', nombre: 'Finanzas', jefeUsuarioId: LUIS.id },
      }),
    );
  });

  it('BR-42: muestra el error de la regla cuando la API rechaza la oficina', async () => {
    servir(TODOS);
    servidor.use(
      http.patch('*/api/v1/areas/:id', () =>
        HttpResponse.json(
          {
            error: {
              codigo: 'REGLA_NEGOCIO',
              mensaje: 'Toda oficina activa tiene un jefe.',
              regla: 'BR-42',
              traceId: 't',
            },
          },
          { status: 422 },
        ),
      ),
    );
    montar(<PantallaAdministracion />);
    fireEvent.click(await screen.findByRole('button', { name: /Desactivar la oficina LEG/ }));
    await confirmarDialogo();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Toda oficina activa tiene un jefe.',
    );
  });

  it('BR-64: crear un usuario muestra la contraseña temporal una sola vez', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaAdministracion />);
    await pestana('Usuarios');
    fireEvent.change(await screen.findByLabelText('Correo del usuario'), {
      target: { value: 'luis@sgd.test' },
    });
    fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value: 'Luis Gómez' } });
    fireEvent.click(screen.getByLabelText(/REGISTRADOR/));
    fireEvent.click(screen.getByRole('button', { name: 'Crear usuario' }));
    await confirmarDialogo();

    expect(await screen.findByText('Temporal-Abc-123')).toBeTruthy();
    expect(enviados.find((e) => e.ruta === '/api/v1/usuarios')?.cuerpo).toEqual({
      correo: 'luis@sgd.test',
      nombreCompleto: 'Luis Gómez',
      rolIds: [ROL.id],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar la contraseña' }));
    expect(screen.queryByText('Temporal-Abc-123')).toBeNull();
  });

  it('BR-64: desbloquea a un usuario bloqueado y restablece su contraseña', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaAdministracion />);
    await pestana('Usuarios');
    expect(await screen.findByText('bloqueado')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Desbloquear a Luis Gómez/ }));

    await confirmarDialogo();
    await waitFor(() => expect(enviados.some((e) => e.ruta.endsWith('/desbloquear'))).toBe(true));
    // Los botones de la fila siguen deshabilitados hasta que la acción termina.
    await screen.findByText('Se desbloqueó a Luis Gómez.');
    fireEvent.click(screen.getByRole('button', { name: /Restablecer contraseña de Luis Gómez/ }));
    await confirmarDialogo();
    expect(await screen.findByText('Otra-Temporal-456')).toBeTruthy();
  });

  it('BR-17: lista y crea terceros; sin ADMINISTRACION · CREAR de VALOR no hay formulario', async () => {
    const enviados = servir(TODOS);
    const { unmount } = montar(<PantallaAdministracion />);
    await pestana('Terceros');
    expect(await screen.findByText('Ferretería Central')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Identificación'), { target: { value: '9-999' } });
    fireEvent.change(screen.getByLabelText('Razón social'), { target: { value: 'Papelería Sur' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear tercero' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados.find((e) => e.ruta === '/api/v1/terceros')?.cuerpo).toMatchObject({
        tipoIdentificacion: 'RUC',
        identificacion: '9-999',
        razonSocial: 'Papelería Sur',
      }),
    );
    unmount();

    // `ADMINISTRACION · CREAR` solo de la categoría administrativa: no alcanza para un tercero de valor.
    servir([
      ...TODOS.filter((p) => !(p.modulo === 'ADMINISTRACION' && p.accion === 'CREAR')),
      permiso('ADMINISTRACION', 'CREAR', 'ADMINISTRATIVO'),
    ]);
    montar(<PantallaAdministracion />);
    await pestana('Terceros');
    expect(await screen.findByText('Ferretería Central')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Crear tercero' })).toBeNull();
  });

  it('BR-61: solo con lectura no hay controles de cambio', async () => {
    servir([permiso('ADMINISTRACION', 'VER'), permiso('SEGURIDAD', 'VER')]);
    montar(<PantallaAdministracion />);
    expect(await screen.findByText('LEG', { selector: 'strong' })).toBeTruthy();
    await pestana('Usuarios');
    await screen.findByText('Luis Gómez');
    expect(screen.queryByRole('button', { name: /Desactivar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Restablecer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crear usuario' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crear oficina' })).toBeNull();
  });

  it('CA-CON-07: envía la versión del feriado y, si otra persona lo cambió, avisa y recarga', async () => {
    servir(TODOS);
    let consultas = 0;
    const versiones: (string | null)[] = [];
    servidor.use(
      http.get('*/api/v1/feriados', () => {
        consultas += 1;
        return HttpResponse.json({ datos: [FERIADO] });
      }),
      http.patch('*/api/v1/feriados/:id', ({ request }) => {
        versiones.push(request.headers.get('If-Match'));
        return HttpResponse.json(
          {
            error: {
              codigo: 'EDICION_CONCURRENTE',
              mensaje:
                'Otra persona modificó este registro mientras lo editabas. Recarga los datos y vuelve a intentarlo.',
              traceId: 't1',
            },
          },
          { status: 412 },
        );
      }),
    );
    montar(<PantallaAdministracion />);
    await pestana('Feriados');
    await screen.findByText('2026-12-08', { selector: 'strong' });
    const antes = consultas;

    fireEvent.click(screen.getByRole('button', { name: /Desactivar el feriado 2026-12-08/ }));
    await confirmarDialogo();
    expect(await screen.findByText(/Otra persona modificó este registro/)).toBeTruthy();
    expect(versiones).toEqual(['W/"1797260400123"']);
    await waitFor(() => expect(consultas).toBeGreaterThan(antes));
  });

  it('CA-CFG-01: lista y crea feriados y los desactiva sin borrarlos', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaAdministracion />);
    await pestana('Feriados');
    expect(await screen.findByText('2026-12-08', { selector: 'strong' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Eliminar/ })).toBeNull();

    fireEvent.change(screen.getByLabelText('Fecha del feriado'), {
      target: { value: '2026-12-24' },
    });
    fireEvent.change(screen.getByLabelText('Descripción del feriado'), {
      target: { value: 'Nochebuena' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear feriado' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'POST',
        ruta: '/api/v1/feriados',
        cuerpo: { fecha: '2026-12-24', descripcion: 'Nochebuena' },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Desactivar el feriado 2026-12-08/ }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'PATCH',
        ruta: `/api/v1/feriados/${FERIADO.id}`,
        cuerpo: { activo: false },
      }),
    );
  });

  it('CA-CFG-01: muestra el error cuando la fecha del feriado ya existe', async () => {
    servir(TODOS);
    servidor.use(
      http.post('*/api/v1/feriados', () =>
        HttpResponse.json(
          {
            error: {
              codigo: 'RECURSO_DUPLICADO',
              mensaje: 'Ya existe un feriado en esa fecha.',
              traceId: 't',
            },
          },
          { status: 409 },
        ),
      ),
    );
    montar(<PantallaAdministracion />);
    await pestana('Feriados');
    fireEvent.change(await screen.findByLabelText('Fecha del feriado'), {
      target: { value: '2026-12-08' },
    });
    fireEvent.change(screen.getByLabelText('Descripción del feriado'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear feriado' }));
    await confirmarDialogo();
    expect(
      (await screen.findByText('Ya existe un feriado en esa fecha.')).textContent,
    ).toBeTruthy();
  });

  it('CA-CFG-03: crea un motivo de un tipo y lo desactiva', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaAdministracion />);
    await pestana('Motivos');
    expect(await screen.findByText('NO_CORRESPONDE', { selector: 'strong' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Tipo de motivo'), { target: { value: 'ANULACION' } });
    fireEvent.change(screen.getByLabelText('Código del motivo'), {
      target: { value: 'DUPLICADO' },
    });
    fireEvent.change(screen.getByLabelText('Descripción del motivo'), {
      target: { value: 'Documento duplicado' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear motivo' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'POST',
        ruta: '/api/v1/motivos',
        cuerpo: { tipo: 'ANULACION', codigo: 'DUPLICADO', descripcion: 'Documento duplicado' },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Desactivar el motivo NO_CORRESPONDE/ }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'PATCH',
        ruta: `/api/v1/motivos/${MOTIVO.id}`,
        cuerpo: { activo: false },
      }),
    );
  });

  it('CA-CFG-05: cambia un parámetro numérico; la zona horaria es fija', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaAdministracion />);
    await pestana('Parámetros');
    const campo = await screen.findByLabelText('Valor de semaforo_porcentaje_aviso');
    expect(screen.queryByLabelText('Valor de zona_horaria')).toBeNull();
    expect(screen.getByText('America/Panama')).toBeTruthy();
    fireEvent.change(campo, { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar semaforo_porcentaje_aviso/ }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'PATCH',
        ruta: '/api/v1/parametros/semaforo_porcentaje_aviso',
        cuerpo: { valor: 60 },
      }),
    );
  });

  it('CA-CFG-05: sin ADMINISTRACION · CONFIGURAR los parámetros son de solo lectura', async () => {
    servir(TODOS.filter((p) => p.accion !== 'CONFIGURAR'));
    montar(<PantallaAdministracion />);
    await pestana('Parámetros');
    expect(await screen.findByText('semaforo_porcentaje_aviso', { selector: 'code' })).toBeTruthy();
    expect(screen.queryByLabelText('Valor de semaforo_porcentaje_aviso')).toBeNull();
  });

  it('TEC: edita una oficina y solo envía lo que cambió, tras confirmar (BR-42)', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaAdministracion />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar la oficina LEG' }));
    const panel = await screen.findByRole('region', { name: 'Editar la oficina LEG' });
    fireEvent.change(within(panel).getByLabelText('Nombre'), { target: { value: 'Jurídico' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Guardar cambios' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'PATCH',
        ruta: `/api/v1/areas/${AREA.id}`,
        cuerpo: { nombre: 'Jurídico' },
      }),
    );
  });

  it('TEC: vaciar un campo obligatorio al editar un tercero muestra el error y no envía (BR-17)', async () => {
    servir(TODOS);
    montar(<PantallaAdministracion />);
    await pestana('Terceros');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar a Ferretería Central' }));
    const panel = await screen.findByRole('region', { name: 'Editar Ferretería Central' });
    fireEvent.change(within(panel).getByLabelText('Razón social'), { target: { value: '' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByRole('link', { name: 'Complete «Razón social»' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
