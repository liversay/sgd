import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { montar } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { CampanaNotificaciones } from './CampanaNotificaciones';

const AVISO = {
  id: 'n1',
  tipo: 'ASIGNADO',
  leida: false,
  creadaEn: '2026-12-01T14:00:00Z',
  documento: { id: 'd1', numero: 'SGD-2026-000101', categoria: 'ADMINISTRATIVO' },
};

function servir(avisos = [AVISO], total = 1, leidas: string[] = []) {
  servidor.use(
    http.get('*/api/v1/notificaciones/no-leidas/conteo', () =>
      HttpResponse.json({ datos: { total } }),
    ),
    http.get('*/api/v1/notificaciones', () => HttpResponse.json({ datos: avisos })),
    http.post('*/api/v1/notificaciones/leer-todas', () => {
      leidas.push('todas');
      return new HttpResponse(null, { status: 204 });
    }),
    http.post('*/api/v1/notificaciones/:id/leer', ({ params }) => {
      leidas.push(String(params.id));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return leidas;
}

describe('CampanaNotificaciones (BR-48)', () => {
  it('TEC: muestra cuántos avisos hay sin leer y los lista al abrirla', async () => {
    servir();
    montar(<CampanaNotificaciones />);
    const boton = await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' });
    fireEvent.click(boton);
    expect(await screen.findByText('Se le asignó el documento SGD-2026-000101')).toBeTruthy();
  });

  it('TEC: marcar un aviso o todos como leídos llama a la API', async () => {
    const leidas = servir();
    montar(<CampanaNotificaciones />);
    fireEvent.click(await screen.findByRole('button', { name: /Notificaciones/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Marcar como leída/ }));
    await waitFor(() => expect(leidas).toEqual(['n1']));
    fireEvent.click(screen.getByRole('button', { name: 'Marcar todas como leídas' }));
    await waitFor(() => expect(leidas).toEqual(['n1', 'todas']));
  });

  it('TEC: sin avisos lo dice y no ofrece marcar todas', async () => {
    servir([], 0);
    montar(<CampanaNotificaciones />);
    fireEvent.click(await screen.findByRole('button', { name: 'Notificaciones, 0 sin leer' }));
    expect(await screen.findByText('No tiene avisos.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Marcar todas como leídas' })).toBeNull();
  });

  it('TEC: describe un aviso de configuración de flujo con el tipo y la etapa (BR-43)', async () => {
    servir([
      {
        id: 'n2',
        tipo: 'CONFIG_FLUJO',
        leida: true,
        creadaEn: '2026-12-01T14:00:00Z',
        configuracion: { tipoDocumento: 'MEMO', etapa: { orden: 2, nombre: 'Revisión' } },
      } as never,
    ]);
    montar(<CampanaNotificaciones />);
    fireEvent.click(await screen.findByRole('button', { name: /Notificaciones/ }));
    expect(await screen.findByText(/MEMO, etapa 2/)).toBeTruthy();
  });
});
