import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaSig } from './PantallaSig';

const permiso = (accion: PermisoEfectivo['accion']): PermisoEfectivo => ({
  modulo: 'SIG',
  accion,
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
});

function servir(acciones: PermisoEfectivo['accion'][], consultas: string[] = []) {
  responderSesion(() =>
    HttpResponse.json({ datos: { ...perfil, permisos: acciones.map(permiso) } }),
  );
  servidor.use(
    http.get('*/api/v1/sig/oficinas', () =>
      HttpResponse.json({ datos: [{ id: 'a1', codigo: 'LEG', nombre: 'Legal' }] }),
    ),
    http.get('*/api/v1/sig/indicadores/resumen', ({ request }) => {
      consultas.push(new URL(request.url).search);
      return HttpResponse.json({
        datos: { documentosRegistrados: 12, tasaDevoluciones: 8.5, moneda: 'PAB' },
      });
    }),
    http.get('*/api/v1/sig/indicadores/carga-trabajo', () =>
      HttpResponse.json({
        datos: {
          porOficina: [{ oficina: 'Legal', pendientes: 4 }],
          porUsuario: [],
        },
      }),
    ),
  );
}

describe('PantallaSig (BR-65, BR-80)', () => {
  it('TEC: el resumen muestra cada indicador como tarjeta', async () => {
    servir(['VER']);
    montar(<PantallaSig />);
    expect(await screen.findByText('Documentos registrados')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText(/^8[.,]5\s%$/)).toBeTruthy();
  });

  it('TEC: un indicador con listas se muestra como tabla y avisa si está vacía', async () => {
    servir(['VER']);
    montar(<PantallaSig />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carga de trabajo' }));
    expect(await screen.findByText('Pendientes')).toBeTruthy();
    expect(screen.getByText('Legal', { selector: 'td' })).toBeTruthy();
    expect(screen.getByText('Sin datos.')).toBeTruthy();
  });

  it('TEC: los filtros viajan a la API con las fechas en hora de Panamá', async () => {
    const consultas: string[] = [];
    servir(['VER'], consultas);
    montar(<PantallaSig />);
    await screen.findByText('Documentos registrados');
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'VALOR' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
    await waitFor(() => expect(consultas.at(-1)).toContain('categoria=VALOR'));
    expect(decodeURIComponent(consultas.at(-1)!)).toContain('desde=2026-12-01T00:00:00-05:00');
  });

  it('TEC: exportar exige SIG · EXPORTAR', async () => {
    servir(['VER']);
    montar(<PantallaSig />);
    await screen.findByText('Documentos registrados');
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull();
  });

  it('TEC: con el permiso ofrece el CSV', async () => {
    servir(['VER', 'EXPORTAR']);
    montar(<PantallaSig />);
    expect(await screen.findByRole('button', { name: 'Exportar CSV' })).toBeTruthy();
  });

  it('TEC: el error de la API se muestra', async () => {
    servir(['VER']);
    servidor.use(
      http.get('*/api/v1/sig/indicadores/resumen', () =>
        HttpResponse.json(
          { error: { codigo: 'SIN_PERMISO', mensaje: 'Sin permiso', traceId: 't' } },
          { status: 403 },
        ),
      ),
    );
    montar(<PantallaSig />);
    expect(await screen.findByText('Sin permiso')).toBeTruthy();
  });
});
