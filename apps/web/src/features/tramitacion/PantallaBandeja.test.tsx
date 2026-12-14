import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaBandeja } from './PantallaBandeja';

const permiso = (
  modulo: PermisoEfectivo['modulo'],
  accion: PermisoEfectivo['accion'],
): PermisoEfectivo => ({
  modulo,
  accion,
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
});

const ELEMENTO = {
  id: 'd1',
  numero: 'SGD-2026-000101',
  categoria: 'ADMINISTRATIVO',
  tipo: { id: 't1', codigo: 'MEMO', nombre: 'Memorando' },
  asunto: 'Solicitud de revisión',
  estado: 'EN_TRAMITE',
  etapaActual: { id: 'e1', orden: 1, nombre: 'Revisión' },
  areaActual: { codigo: 'LEG', nombre: 'Legal' },
  responsable: null,
  oficinaIngresoEn: '2026-12-14T14:00:00Z',
  oficinaVenceEn: '2027-01-28T04:59:59Z',
  semaforo: 'POR_VENCER',
};
const detalle = (acciones: string[]) => ({
  ...ELEMENTO,
  descripcion: 'Texto del documento',
  accionesDisponibles: acciones,
});

function servir(acciones: string[], enviados: { ruta: string; cuerpo: unknown }[] = []) {
  responderSesion(() =>
    HttpResponse.json({
      datos: {
        ...perfil,
        permisos: [
          permiso('TRAMITACION', 'VER'),
          permiso('REGISTRO', 'VER'),
          permiso('TRAMITACION', 'REASIGNAR'),
        ],
      },
    }),
  );
  servidor.use(
    http.get('*/api/v1/bandejas/administrativos', ({ request }) =>
      HttpResponse.json({
        datos: new URL(request.url).searchParams.get('vista') === 'oficina' ? [] : [ELEMENTO],
      }),
    ),
    http.get('*/api/v1/bandejas/administrativos/devueltos', () => HttpResponse.json({ datos: [] })),
    http.get('*/api/v1/bandejas/valor', () => HttpResponse.json({ datos: [] })),
    http.get('*/api/v1/documentos/administrativos/d1', () =>
      HttpResponse.json({ datos: detalle(acciones) }),
    ),
    http.get('*/api/v1/motivos', ({ request }) =>
      HttpResponse.json({
        datos: [
          {
            id: 'm1',
            codigo: new URL(request.url).searchParams.get('tipo') ?? '',
            descripcion: 'Falta información',
          },
        ],
      }),
    ),
    http.get('*/api/v1/documentos/administrativos/d1/destinos-devolucion', () =>
      HttpResponse.json({ datos: [{ id: 'e1', orden: 1, nombre: 'Revisión' }] }),
    ),
    http.get('*/api/v1/documentos/administrativos/d1/reasignables', () =>
      HttpResponse.json({
        datos: [{ id: 'u2', nombreCompleto: 'Tomás Rey', areaCodigo: 'LEG' }],
      }),
    ),
    http.post(
      '*/api/v1/documentos/administrativos/d1/acciones/:accion',
      async ({ request, params }) => {
        enviados.push({ ruta: String(params.accion), cuerpo: await request.json() });
        return HttpResponse.json({ datos: { documento: detalle([]), movimiento: {} } });
      },
    ),
  );
  return enviados;
}

const abrir = async () => {
  montar(<PantallaBandeja />);
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir SGD-2026-000101' }));
  await screen.findByRole('group', { name: 'Acciones' });
};

describe('PantallaBandeja (BR-35, BR-36, BR-41)', () => {
  it('TEC: lista lo pendiente con su etapa y su semáforo (BR-36)', async () => {
    servir(['APROBAR']);
    montar(<PantallaBandeja />);
    expect(await screen.findByText('SGD-2026-000101')).toBeTruthy();
    expect(screen.getByText(/Etapa 1: Revisión/)).toBeTruthy();
    expect(screen.getByText('Por vencer')).toBeTruthy();
  });

  it('TEC: busca un documento por su número, completo o parcial', async () => {
    servir(['APROBAR']);
    montar(<PantallaBandeja />);
    await screen.findByText('SGD-2026-000101');
    const buscador = screen.getByLabelText('Buscar por número de documento');
    fireEvent.change(buscador, { target: { value: '000999' } });
    expect(
      await screen.findByText(/Ningún documento de esta bandeja coincide con «000999»/),
    ).toBeTruthy();
    fireEvent.change(buscador, { target: { value: '101' } });
    expect(await screen.findByText('SGD-2026-000101')).toBeTruthy();
  });

  it('TEC: la bandeja de la oficina vacía lo avisa', async () => {
    servir(['APROBAR']);
    montar(<PantallaBandeja />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mi oficina' }));
    expect(await screen.findByText('No hay documentos en esta bandeja.')).toBeTruthy();
  });

  it('TEC: solo ofrece las acciones que la API dice que el usuario puede hacer (BR-36)', async () => {
    servir(['APROBAR', 'DEVOLVER']);
    await abrir();
    expect(screen.getByRole('button', { name: 'Aprobar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Devolver' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rechazar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archivar' })).toBeNull();
  });

  it('BR-33: todo comentario es obligatorio y de al menos 20 caracteres', async () => {
    const enviados = servir(['APROBAR']);
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    expect(
      (await screen.findAllByText('Escriba un comentario que explique la acción')).length,
    ).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Comentario'), { target: { value: 'Conforme' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    expect(
      (await screen.findAllByText('El comentario debe tener al menos 20 caracteres')).length,
    ).toBeGreaterThan(0);
    expect(enviados).toHaveLength(0);
  });

  it('TEC: aprobar envía el comentario y cierra el formulario', async () => {
    const enviados = servir(['APROBAR']);
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    fireEvent.change(screen.getByLabelText('Comentario'), {
      target: { value: 'Conforme con el trámite realizado' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    await confirmarDialogo();
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toEqual({
      ruta: 'aprobar',
      cuerpo: { comentario: 'Conforme con el trámite realizado' },
    });
    await screen.findByRole('group', { name: 'Acciones' });
  });

  it('TEC: rechazar pide un motivo del catálogo y un comentario (BR-34)', async () => {
    const enviados = servir(['RECHAZAR']);
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
    await screen.findByRole('option', { name: 'Falta información' });
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Comentario'), {
      target: { value: 'No procede por falta de sustento' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
    await confirmarDialogo();
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toEqual({
      ruta: 'rechazar',
      cuerpo: { comentario: 'No procede por falta de sustento', motivoId: 'm1' },
    });
  });

  it('TEC: devolver ofrece las etapas anteriores y la oficina de origen (BR-35)', async () => {
    const enviados = servir(['DEVOLVER']);
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Devolver' }));
    const destino = await screen.findByLabelText('Destino de la devolución');
    await screen.findByRole('option', { name: 'Etapa 1: Revisión' });
    expect(screen.getByRole('option', { name: 'Oficina de origen (registrador)' })).toBeTruthy();
    await screen.findByRole('option', { name: 'Falta información' });
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'm1' } });
    fireEvent.change(destino, { target: { value: 'origen' } });
    fireEvent.change(screen.getByLabelText('Comentario'), {
      target: { value: 'Falta el anexo B del expediente' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Devolver' }));
    await confirmarDialogo();
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toEqual({
      ruta: 'devolver',
      cuerpo: {
        comentario: 'Falta el anexo B del expediente',
        motivoId: 'm1',
        etapaDestinoId: null,
      },
    });
  });

  it('TEC: asignar ofrece los usuarios que el jefe puede elegir (BR-41)', async () => {
    const enviados = servir(['REASIGNAR']);
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Asignar' }));
    await screen.findByRole('option', { name: 'Tomás Rey (LEG)' });
    fireEvent.change(screen.getByLabelText('Usuario de destino'), { target: { value: 'u2' } });
    fireEvent.change(screen.getByLabelText('Comentario'), {
      target: { value: 'Por carga de trabajo de la oficina' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Asignar' }));
    await confirmarDialogo();
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toEqual({
      ruta: 'reasignar',
      cuerpo: { comentario: 'Por carga de trabajo de la oficina', usuarioDestinoId: 'u2' },
    });
  });

  it('TEC: anular pide un motivo de anulación y un comentario (BR-34)', async () => {
    const enviados = servir(['ANULAR']);
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Anular' }));
    await screen.findByRole('option', { name: 'Falta información' });
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Comentario'), {
      target: { value: 'Documento duplicado por error de captura' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Anular' }));
    await confirmarDialogo();
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toEqual({
      ruta: 'anular',
      cuerpo: { comentario: 'Documento duplicado por error de captura', motivoId: 'm1' },
    });
  });

  it('TEC: el error de la API se muestra y el formulario sigue abierto', async () => {
    servir(['APROBAR']);
    servidor.use(
      http.post('*/api/v1/documentos/administrativos/d1/acciones/aprobar', () =>
        HttpResponse.json(
          { error: { codigo: 'SIN_PERMISO', mensaje: 'Segregación de funciones', traceId: 't' } },
          { status: 403 },
        ),
      ),
    );
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    fireEvent.change(screen.getByLabelText('Comentario'), {
      target: { value: 'Conforme con el trámite realizado' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    await confirmarDialogo();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Segregación de funciones')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Formulario para aprobar' })).toBeTruthy();
  });

  it('BR-52: quien solo registra y corrige ve directamente los devueltos a su oficina', async () => {
    servir([]);
    responderSesion(() =>
      HttpResponse.json({
        datos: {
          ...perfil,
          permisos: [permiso('REGISTRO', 'VER'), permiso('REGISTRO', 'EDITAR')],
        },
      }),
    );
    montar(<PantallaBandeja />);
    const devueltos = await screen.findByRole('button', { name: 'Devueltos a mi oficina' });
    await waitFor(() => expect(devueltos.getAttribute('aria-pressed')).toBe('true'));
    expect(screen.queryByRole('button', { name: 'Pendientes' })).toBeNull();
  });
});
