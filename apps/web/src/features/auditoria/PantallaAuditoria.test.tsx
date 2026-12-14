import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaAuditoria } from './PantallaAuditoria';

const permiso = (accion: PermisoEfectivo['accion']): PermisoEfectivo => ({
  modulo: 'AUDITORIA',
  accion,
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
});
const evento = (id: number) => ({
  id,
  ocurridoEn: '2026-12-01T14:00:00Z',
  usuario: { id: 'u1', nombreCompleto: 'Ana Pérez' },
  accion: 'documento.registrar',
  entidad: 'documento',
  entidadId: 'x',
  documento: { id: 'd1', numero: 'SGD-2026-000101' },
});

function servir(acciones: PermisoEfectivo['accion'][], consultas: string[] = []) {
  responderSesion(() =>
    HttpResponse.json({ datos: { ...perfil, permisos: acciones.map(permiso) } }),
  );
  servidor.use(
    http.get('*/api/v1/auditoria/bitacora', ({ request }) => {
      const url = new URL(request.url);
      consultas.push(url.search);
      return HttpResponse.json(
        url.searchParams.get('despuesDeId')
          ? { datos: [evento(1)], siguiente: null }
          : { datos: [evento(2)], siguiente: 2 },
      );
    }),
    http.get('*/api/v1/auditoria/bitacora/2', () =>
      HttpResponse.json({
        datos: {
          ...evento(2),
          antes: null,
          despues: { asunto: 'Nuevo' },
          ip: '10.0.0.1',
          hash: 'abc',
        },
      }),
    ),
    http.get('*/api/v1/auditoria/sellos', () =>
      HttpResponse.json({
        datos: [
          {
            id: 7,
            generadoEn: '2026-12-01T05:00:00Z',
            ultimoBitacoraId: 2,
            ultimoHash: 'h',
            notificados: 3,
          },
        ],
      }),
    ),
    http.get('*/api/v1/auditoria/procesos', () =>
      HttpResponse.json({
        datos: [
          {
            nombre: 'plazos',
            situacion: 'OK',
            intervaloMinutos: 15,
            ultimoInicio: '2026-12-01T15:00:00Z',
            ultimoExito: '2026-12-01T15:00:01Z',
            ultimoFallo: null,
            ultimoError: null,
            ultimaDuracionMs: 900,
            ejecuciones: 4,
            fallos: 0,
          },
          {
            nombre: 'sello',
            situacion: 'FALLANDO',
            intervaloMinutos: 1,
            ultimoInicio: '2026-12-01T15:01:00Z',
            ultimoExito: null,
            ultimoFallo: '2026-12-01T15:01:00Z',
            ultimoError: 'lock_timeout',
            ultimaDuracionMs: 2000,
            ejecuciones: 3,
            fallos: 3,
          },
        ],
      }),
    ),
    http.post('*/api/v1/auditoria/bitacora/verificaciones', () =>
      HttpResponse.json({
        datos: {
          integra: false,
          eventosVerificados: 10,
          ultimoEventoId: 10,
          primerEventoInvalido: { id: 4, accion: 'documento.editar', entidad: 'documento' },
          sello: null,
          duracionMs: 12,
          verificadoEn: '2026-12-01T05:00:00Z',
        },
      }),
    ),
  );
}

describe('PantallaAuditoria (BR-71, BR-72, BR-73, BR-75)', () => {
  it('TEC: lista los eventos, carga más con el cursor y muestra los sellos', async () => {
    servir(['VER']);
    montar(<PantallaAuditoria />);
    expect(await screen.findByText('n.º 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    expect(await screen.findByText('n.º 1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
    expect(await screen.findByText(/hasta el evento 2 · 3 avisados/)).toBeTruthy();
  });

  it('TEC: los filtros viajan a la API con las fechas en hora de Panamá', async () => {
    const consultas: string[] = [];
    servir(['VER'], consultas);
    montar(<PantallaAuditoria />);
    await screen.findByText('n.º 2');
    fireEvent.change(screen.getByLabelText('Acción'), { target: { value: 'documento.editar' } });
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(consultas.at(-1)).toContain('accion=documento.editar'));
    expect(decodeURIComponent(consultas.at(-1)!)).toContain(
      'ocurridoDesde=2026-12-01T00:00:00-05:00',
    );
  });

  it('TEC: el detalle de un evento muestra el antes, el después y el hash', async () => {
    servir(['VER']);
    montar(<PantallaAuditoria />);
    fireEvent.click(await screen.findByRole('button', { name: 'Detalle del evento 2' }));
    expect(await screen.findByText('Hash: abc')).toBeTruthy();
    expect(screen.getByLabelText('Después').textContent).toContain('Nuevo');
  });

  it('TEC: verificar la integridad avisa de una alteración y dice cuál fue el primer evento inválido (BR-73)', async () => {
    servir(['VER', 'VERIFICAR']);
    montar(<PantallaAuditoria />);
    fireEvent.click(await screen.findByRole('button', { name: 'Verificar integridad' }));
    await confirmarDialogo();
    expect(await screen.findByText('Alteración detectada')).toBeTruthy();
    expect(screen.getByText(/Primer evento inválido/).textContent).toContain(
      'n.º 4 (documento.editar)',
    );
  });

  it('TEC: sin VERIFICAR ni EXPORTAR no ofrece verificar, exportar ni descargar sellos', async () => {
    servir(['VER']);
    montar(<PantallaAuditoria />);
    await screen.findByText(/hasta el evento 2/);
    expect(screen.queryByRole('button', { name: 'Verificar integridad' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Descargar sello/ })).toBeNull();
  });

  it('TEC: con los permisos ofrece exportar y descargar el sello', async () => {
    servir(['VER', 'VERIFICAR', 'EXPORTAR']);
    montar(<PantallaAuditoria />);
    expect(await screen.findByRole('button', { name: 'Exportar CSV' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Descargar sello 7' })).toBeTruthy();
  });

  it('TEC: el error de la API se muestra', async () => {
    servir(['VER']);
    servidor.use(
      http.get('*/api/v1/auditoria/bitacora', () =>
        HttpResponse.json(
          { error: { codigo: 'SIN_PERMISO', mensaje: 'Sin permiso', traceId: 't' } },
          { status: 403 },
        ),
      ),
    );
    montar(<PantallaAuditoria />);
    expect(await screen.findByText('Sin permiso')).toBeTruthy();
  });

  it('muestra la acción en español y oculta los recálculos automáticos hasta pedirlos', async () => {
    servir(['VER']);
    servidor.use(
      http.get('*/api/v1/auditoria/bitacora', () =>
        HttpResponse.json({
          datos: [evento(3), { ...evento(4), usuario: null, accion: 'documento.semaforo' }],
          siguiente: null,
        }),
      ),
    );
    montar(<PantallaAuditoria />);
    const tabla = await screen.findByRole('region', { name: 'Eventos de la bitácora' });
    expect(within(tabla).getByText('Registró un documento')).toBeTruthy();
    expect(within(tabla).queryByText('Cambió el semáforo de un plazo')).toBeNull();
    expect(screen.getByText('(1 ocultos)')).toBeTruthy();

    fireEvent.click(screen.getByRole('checkbox', { name: /recálculos automáticos/ }));
    expect(await within(tabla).findByText('Cambió el semáforo de un plazo')).toBeTruthy();
  });

  it('TEC: muestra el estado de los procesos automáticos y el último fallo', async () => {
    servir(['VER']);
    montar(<PantallaAuditoria />);
    const lista = await screen.findByRole('list', { name: 'Procesos automáticos' });
    const [plazos, sello] = within(lista).getAllByRole('listitem');
    expect(within(plazos!).getByText('Al día')).toBeTruthy();
    expect(plazos!.textContent).toContain('cada 15 min · 0 fallos en 4 ejecuciones');
    expect(within(sello!).getByText('Con fallos')).toBeTruthy();
    expect(sello!.textContent).toContain('Todavía no hay una ejecución correcta');
    expect(sello!.textContent).toContain('lock_timeout');
  });
});
