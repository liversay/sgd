import { COMBINACIONES_VALIDAS, type PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { App } from '../../App';
import { PantallaSeguridad } from './PantallaSeguridad';

const permiso = (accion: PermisoEfectivo['accion']): PermisoEfectivo => ({
  modulo: 'SEGURIDAD',
  accion,
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
});
const VER = [permiso('VER')];
const TODOS = [permiso('VER'), permiso('CREAR'), permiso('EDITAR'), permiso('CONFIGURAR')];

const ROL = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0010',
  codigo: 'REVISOR',
  nombre: 'Revisor',
  activo: true,
};
const OTRO = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0011',
  codigo: 'AUDITOR',
  nombre: 'Auditor',
  activo: false,
};
const USUARIO = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0020',
  nombreCompleto: 'Luis Gómez',
  cargo: null,
  activo: true,
  rolIds: [ROL.id],
};
const PERMISO_GUARDADO = {
  id: 'p1',
  modulo: 'REGISTRO',
  accion: 'VER',
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
  activo: true,
};

const MEMO = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0101',
  categoria: 'ADMINISTRATIVO',
  codigo: 'MEMO',
  claseValor: null,
  nombre: 'Memorando',
  descripcion: null,
  confidencialPorDefecto: false,
  activo: true,
};

const apartado = async (nombre: string) =>
  fireEvent.click(await screen.findByRole('tab', { name: nombre }));
/** Un usuario en la lista de la izquierda (no el botón de guardar de su panel). */
const usuario = async (nombre: RegExp) =>
  within(await screen.findByRole('navigation', { name: 'Usuarios' })).findByRole('button', {
    name: nombre,
  });
const fila = (nombre: string) => screen.findByRole('rowheader', { name: nombre });

function servir(permisos: PermisoEfectivo[]) {
  responderSesion(() => HttpResponse.json({ datos: { ...perfil, permisos } }));
  const enviados: { metodo: string; ruta: string; cuerpo: unknown }[] = [];
  const registrar = async (request: Request) => {
    enviados.push({
      metodo: request.method,
      ruta: new URL(request.url).pathname,
      cuerpo: await request.json(),
    });
  };
  servidor.use(
    http.get('*/api/v1/roles', () => HttpResponse.json({ datos: [ROL, OTRO] })),
    http.get('*/api/v1/roles/:id/permisos', () => HttpResponse.json({ datos: [PERMISO_GUARDADO] })),
    http.get('*/api/v1/permisos/catalogo', () =>
      HttpResponse.json({ datos: { combinaciones: COMBINACIONES_VALIDAS } }),
    ),
    http.get('*/api/v1/usuarios', () => HttpResponse.json({ datos: [USUARIO] })),
    http.get('*/api/v1/tipos-documento', () => HttpResponse.json({ datos: [MEMO] })),
    http.post('*/api/v1/roles', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: { ...ROL, id: 'nuevo' } }, { status: 201 });
    }),
    http.put('*/api/v1/roles/:id/permisos', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: [PERMISO_GUARDADO] });
    }),
    http.put('*/api/v1/usuarios/:id/roles', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: { rolIds: [] } });
    }),
  );
  return enviados;
}

describe('PantallaSeguridad (docs/06 §7)', () => {
  it('BR-61: sin SEGURIDAD · VER muestra «Sin acceso» y no consulta nada', async () => {
    servir([]);
    montar(<PantallaSeguridad />);
    // La sesión aún no cargó: sin permisos no hay nada que mostrar.
    expect(await screen.findByText(/Sin acceso/)).toBeTruthy();
    expect(screen.queryByText('Roles')).toBeNull();
  });

  it('BR-63: con solo VER lista roles y permisos pero sin controles de cambio', async () => {
    servir(VER);
    montar(<App />);
    const menu = await screen.findByRole('navigation', { name: 'Secciones' });
    fireEvent.click(within(menu).getByRole('link', { name: 'Seguridad' }));

    expect(await screen.findByText('REVISOR')).toBeTruthy();
    expect(screen.getByText('inactivo')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Nuevo rol' })).toBeNull();
    await apartado('Permisos por rol');
    expect(await fila('Registro · Ver')).toBeTruthy();
    await apartado('Roles de los usuarios');
    expect(await usuario(/Luis Gómez/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Crear rol' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Guardar permisos/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Guardar roles/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Desactivar/ })).toBeNull();
  });

  it('BR-61: sin SEGURIDAD · VER el menú no ofrece la sección', async () => {
    servir([]);
    montar(<App />);
    await screen.findByRole('button', { name: 'Cerrar sesión' });
    expect(screen.queryByRole('link', { name: 'Seguridad' })).toBeNull();
  });

  it('BR-60: añade un permiso con alcance de categoría y lo guarda completo', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaSeguridad />);
    await apartado('Permisos por rol');
    await fila('Registro · Ver');

    fireEvent.change(screen.getByLabelText('Módulo'), { target: { value: 'TRAMITACION' } });
    fireEvent.change(screen.getByLabelText('Acción'), { target: { value: 'ANULAR' } });
    fireEvent.change(screen.getByLabelText('Alcance'), { target: { value: 'ADMINISTRATIVO' } });
    fireEvent.change(screen.getByLabelText('Oficina'), { target: { value: 'PROPIA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar permisos' }));
    await confirmarDialogo();

    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({
      metodo: 'PUT',
      cuerpo: {
        permisos: [
          { modulo: 'REGISTRO', accion: 'VER', alcanceOficina: 'TODAS' },
          {
            modulo: 'TRAMITACION',
            accion: 'ANULAR',
            categoria: 'ADMINISTRATIVO',
            alcanceOficina: 'PROPIA',
          },
        ],
      },
    });
  });

  it('CA-RBAC-03: añade un permiso de un solo tipo y lo guarda con su tipo', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaSeguridad />);
    await apartado('Permisos por rol');
    await fila('Registro · Ver');

    fireEvent.change(screen.getByLabelText('Alcance'), { target: { value: 'tipo' } });
    fireEvent.change(await screen.findByLabelText('Tipo de documento'), {
      target: { value: MEMO.id },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir' }));
    expect(await screen.findByText('Tipo MEMO')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar permisos' }));
    await confirmarDialogo();

    await waitFor(() => expect(enviados).toHaveLength(1));
    expect((enviados[0]!.cuerpo as { permisos: unknown[] }).permisos.at(-1)).toMatchObject({
      modulo: 'REGISTRO',
      accion: 'VER',
      categoria: null,
      tipoDocumentoId: MEMO.id,
    });
  });

  it('CA-RBAC-03: un permiso por tipo ya guardado no se pierde al guardar otro cambio', async () => {
    const enviados = servir(TODOS);
    servidor.use(
      http.get('*/api/v1/roles/:id/permisos', () =>
        HttpResponse.json({
          datos: [PERMISO_GUARDADO, { ...PERMISO_GUARDADO, id: 'p2', tipoDocumentoId: MEMO.id }],
        }),
      ),
    );
    montar(<PantallaSeguridad />);
    await apartado('Permisos por rol');
    expect(await screen.findByText('Tipo MEMO')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /Quitar/ })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar permisos' }));
    await confirmarDialogo();
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect((enviados[0]!.cuerpo as { permisos: unknown[] }).permisos).toEqual([
      expect.objectContaining({ tipoDocumentoId: MEMO.id }),
    ]);
  });

  it('BR-65: el alcance de oficina solo se ofrece donde se admite', async () => {
    servir(TODOS);
    montar(<PantallaSeguridad />);
    await apartado('Permisos por rol');
    await fila('Registro · Ver');

    fireEvent.change(screen.getByLabelText('Módulo'), { target: { value: 'SEGURIDAD' } });
    const oficinas = within(screen.getByLabelText('Oficina')).getAllByRole('option');
    expect(oficinas.map((o) => o.textContent)).toEqual(['Todas las oficinas']);
  });

  it('BR-50: quitar un permiso lo saca de la lista y el guardado no lo incluye', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaSeguridad />);
    await apartado('Permisos por rol');
    await fila('Registro · Ver');

    fireEvent.click(screen.getByRole('button', { name: 'Quitar Registro · Ver' }));
    expect(screen.getByText(/todo está denegado/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar permisos' }));
    await confirmarDialogo();

    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]!.cuerpo).toEqual({ permisos: [] });
  });

  it('BR-63: crea un rol y muestra el error de la API', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaSeguridad />);
    await apartado('Nuevo rol');

    fireEvent.change(screen.getByLabelText('Código del rol'), { target: { value: 'PASANTE' } });
    fireEvent.change(screen.getByLabelText('Nombre del rol'), { target: { value: 'Pasante' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear rol' }));
    await confirmarDialogo();
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({
      metodo: 'POST',
      cuerpo: { codigo: 'PASANTE', nombre: 'Pasante' },
    });
    // Al terminar bien, el formulario se limpia: solo entonces se vuelve a llenar.
    await waitFor(() =>
      expect((screen.getByLabelText('Código del rol') as HTMLInputElement).value).toBe(''),
    );
    fireEvent.change(screen.getByLabelText('Código del rol'), { target: { value: 'PASANTE' } });
    fireEvent.change(screen.getByLabelText('Nombre del rol'), { target: { value: 'Pasante' } });

    servidor.use(
      http.post('*/api/v1/roles', () =>
        HttpResponse.json(
          {
            error: {
              codigo: 'RECURSO_DUPLICADO',
              mensaje: 'Ya existe un rol con el código PASANTE.',
              traceId: 't',
            },
          },
          { status: 409 },
        ),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Crear rol' }));
    await confirmarDialogo();
    expect((await screen.findByRole('alert')).textContent).toContain('Ya existe un rol');
  });

  it('BR-60: asigna roles a un usuario con los roles marcados', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaSeguridad />);
    await apartado('Roles de los usuarios');
    fireEvent.click(await usuario(/Luis Gómez/));

    const marca = screen.getByRole('checkbox', { name: /REVISOR/ });
    expect((marca as HTMLInputElement).checked).toBe(true);
    fireEvent.click(marca);
    fireEvent.click(screen.getByRole('button', { name: /Guardar roles de Luis Gómez/ }));
    await confirmarDialogo();

    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toMatchObject({ metodo: 'PUT', cuerpo: { rolIds: [] } });
    // El rol inactivo no se ofrece si el usuario no lo tiene.
    expect(screen.queryByRole('checkbox', { name: /AUDITOR/ })).toBeNull();
  });

  it('el menú ofrece los cuatro apartados y un buscador por nombre filtra a los usuarios', async () => {
    servir(TODOS);
    montar(<PantallaSeguridad />);
    for (const nombre of ['Roles', 'Nuevo rol', 'Permisos por rol', 'Roles de los usuarios']) {
      expect(await screen.findByRole('tab', { name: nombre })).toBeTruthy();
    }
    await apartado('Roles de los usuarios');
    await usuario(/Luis Gómez/);
    fireEvent.change(screen.getByLabelText('Buscar usuario por nombre'), {
      target: { value: 'gomez' },
    });
    expect(await usuario(/Luis Gómez/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Rosa Quintero/ })).toBeNull();
    // El panel de la derecha sigue a la lista: muestra a quien queda a la vista.
    expect(screen.getByText('Roles de Luis Gómez')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Buscar usuario por nombre'), {
      target: { value: 'zzz' },
    });
    expect(screen.getByText('Ningún usuario coincide.')).toBeTruthy();
  });
});
