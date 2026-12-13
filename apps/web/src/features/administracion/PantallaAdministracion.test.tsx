import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { montar, perfil, responderSesion } from '../../../test/api';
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
    expect(screen.getByText(/jefe: Luis Gómez/)).toBeTruthy();

    fireEvent.change(await screen.findByLabelText('Código de la oficina'), {
      target: { value: 'FIN' },
    });
    fireEvent.change(screen.getByLabelText('Nombre de la oficina'), {
      target: { value: 'Finanzas' },
    });
    fireEvent.change(screen.getByLabelText('Jefe de la oficina'), { target: { value: LUIS.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear oficina' }));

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
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Toda oficina activa tiene un jefe.',
    );
  });

  it('BR-64: crear un usuario muestra la contraseña temporal una sola vez', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaAdministracion />);
    fireEvent.change(await screen.findByLabelText('Correo del usuario'), {
      target: { value: 'luis@sgd.test' },
    });
    fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value: 'Luis Gómez' } });
    fireEvent.click(screen.getByLabelText(/REGISTRADOR/));
    fireEvent.click(screen.getByRole('button', { name: 'Crear usuario' }));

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
    expect(await screen.findByText('bloqueado')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Desbloquear a Luis Gómez/ }));
    await waitFor(() => expect(enviados.some((e) => e.ruta.endsWith('/desbloquear'))).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: /Restablecer contraseña de Luis Gómez/ }));
    expect(await screen.findByText('Otra-Temporal-456')).toBeTruthy();
  });

  it('BR-17: lista y crea terceros; sin ADMINISTRACION · CREAR de VALOR no hay formulario', async () => {
    const enviados = servir(TODOS);
    const { unmount } = montar(<PantallaAdministracion />);
    expect(await screen.findByText('Ferretería Central')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Identificación'), { target: { value: '9-999' } });
    fireEvent.change(screen.getByLabelText('Razón social'), { target: { value: 'Papelería Sur' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear tercero' }));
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
    expect(await screen.findByText('Ferretería Central')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Crear tercero' })).toBeNull();
  });

  it('BR-61: solo con lectura no hay controles de cambio', async () => {
    servir([permiso('ADMINISTRACION', 'VER'), permiso('SEGURIDAD', 'VER')]);
    montar(<PantallaAdministracion />);
    expect(await screen.findByText('LEG', { selector: 'strong' })).toBeTruthy();
    await screen.findByText('Luis Gómez');
    expect(screen.queryByRole('button', { name: /Desactivar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Restablecer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crear usuario' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Crear oficina' })).toBeNull();
  });
});
