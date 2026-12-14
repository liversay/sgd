import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaExpedientes } from './PantallaExpedientes';

const permiso = (accion: PermisoEfectivo['accion']): PermisoEfectivo => ({
  modulo: 'EXPEDIENTES',
  accion,
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
});
const EXP = {
  id: 'x1',
  codigo: 'EXP-2026-000001',
  titulo: 'Contrato Alfa',
  descripcion: 'Todo el trámite',
  activo: true,
  creadoEn: '2026-12-01T14:00:00Z',
};
const DOC = {
  id: 'd1',
  numero: 'SGD-2026-000101',
  categoria: 'ADMINISTRATIVO',
  tipo: { id: 't', codigo: 'MEMO', nombre: 'Memorando' },
  estado: 'EN_TRAMITE',
  relacion: 'PRINCIPAL',
  activo: true,
};

function servir(
  acciones: PermisoEfectivo['accion'][],
  enviados: { ruta: string; cuerpo: unknown }[] = [],
) {
  responderSesion(() =>
    HttpResponse.json({ datos: { ...perfil, permisos: acciones.map(permiso) } }),
  );
  servidor.use(
    http.get('*/api/v1/expedientes', () =>
      HttpResponse.json({
        datos: [EXP],
        paginacion: { pagina: 1, tamano: 25, total: 1, totalPaginas: 1 },
      }),
    ),
    http.post('*/api/v1/expedientes', async ({ request }) => {
      enviados.push({ ruta: 'crear', cuerpo: await request.json() });
      return HttpResponse.json({ datos: EXP }, { status: 201 });
    }),
    http.get('*/api/v1/expedientes/x1', () =>
      HttpResponse.json({
        datos: {
          ...EXP,
          documentos: [
            DOC,
            { ...DOC, id: 'd2', numero: 'SGD-2026-000102', relacion: 'ANEXO', activo: false },
          ],
          documentosOcultos: 1,
        },
      }),
    ),
    http.patch('*/api/v1/expedientes/x1/documentos/:doc', async ({ request, params }) => {
      enviados.push({ ruta: `vinculo ${String(params.doc)}`, cuerpo: await request.json() });
      return HttpResponse.json({ datos: {} });
    }),
    http.patch('*/api/v1/expedientes/x1', async ({ request }) => {
      enviados.push({ ruta: 'editar', cuerpo: await request.json() });
      return HttpResponse.json({ datos: { ...EXP, activo: false } });
    }),
    http.post('*/api/v1/expedientes/x1/documentos', async ({ request }) => {
      enviados.push({ ruta: 'vincular', cuerpo: await request.json() });
      return HttpResponse.json({ datos: {} }, { status: 201 });
    }),
    http.get('*/api/v1/documentos/administrativos', () =>
      HttpResponse.json({
        datos: [{ ...DOC, id: 'd9', numero: 'SGD-2026-000109', asunto: 'x', confidencial: false }],
        paginacion: { pagina: 1, tamano: 25, total: 1, totalPaginas: 1 },
      }),
    ),
    http.get('*/api/v1/documentos/valor', () =>
      HttpResponse.json(
        { error: { codigo: 'SIN_PERMISO', mensaje: 'no', traceId: 't' } },
        { status: 403 },
      ),
    ),
  );
  return enviados;
}

describe('PantallaExpedientes (BR-50, BR-62, BR-65)', () => {
  it('TEC: lista los expedientes y abre el detalle con sus documentos y los que no se ven', async () => {
    servir(['VER']);
    montar(<PantallaExpedientes />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir EXP-2026-000001' }));
    expect(await screen.findByText('SGD-2026-000101')).toBeTruthy();
    expect(screen.getByText('SGD-2026-000102')).toBeTruthy();
    expect(screen.getByText('Desvinculado')).toBeTruthy();
    expect(screen.getByText(/Hay 1 documento\(s\) que no tiene permiso para ver/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Desvincular/ })).toBeNull();
    expect(screen.queryByRole('form', { name: 'Vincular documento' })).toBeNull();
  });

  it('TEC: crear un expediente envía el título y abre el nuevo', async () => {
    const enviados = servir(['VER', 'CREAR']);
    montar(<PantallaExpedientes />);
    fireEvent.change(await screen.findByLabelText('Título'), {
      target: { value: 'Contrato Alfa' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear expediente' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toEqual([{ ruta: 'crear', cuerpo: { titulo: 'Contrato Alfa' } }]),
    );
    expect(await screen.findByLabelText('Expediente EXP-2026-000001')).toBeTruthy();
  });

  it('TEC: sin CREAR no ofrece el formulario ni exportar', async () => {
    servir(['VER']);
    montar(<PantallaExpedientes />);
    await screen.findByText('Contrato Alfa');
    expect(screen.queryByRole('form', { name: 'Nuevo expediente' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull();
  });

  it('TEC: desvincular, reactivar y desactivar el expediente llaman a la API', async () => {
    const enviados = servir(['VER', 'EDITAR']);
    montar(<PantallaExpedientes />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir EXP-2026-000001' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Desvincular SGD-2026-000101' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({ ruta: 'vinculo d1', cuerpo: { activo: false } }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reactivar SGD-2026-000102' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({ ruta: 'vinculo d2', cuerpo: { activo: true } }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({ ruta: 'editar', cuerpo: { activo: false } }),
    );
  });

  it('TEC: vincular busca el documento por número y lo asocia con la relación elegida', async () => {
    const enviados = servir(['VER', 'EDITAR']);
    montar(<PantallaExpedientes />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir EXP-2026-000001' }));
    fireEvent.change(await screen.findByLabelText('Número del documento'), {
      target: { value: '000109' },
    });
    fireEvent.change(screen.getByLabelText('Relación'), { target: { value: 'RESPUESTA' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Buscar' }).at(-1)!);
    fireEvent.click(await screen.findByRole('button', { name: 'Vincular SGD-2026-000109' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        ruta: 'vincular',
        cuerpo: { documentoId: 'd9', relacion: 'RESPUESTA' },
      }),
    );
  });

  it('TEC: el error de la API se muestra', async () => {
    servir(['VER']);
    servidor.use(
      http.get('*/api/v1/expedientes', () =>
        HttpResponse.json(
          { error: { codigo: 'SIN_PERMISO', mensaje: 'Sin permiso', traceId: 't' } },
          { status: 403 },
        ),
      ),
    );
    montar(<PantallaExpedientes />);
    expect(await screen.findByText('Sin permiso')).toBeTruthy();
  });
});
