import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaConsulta } from './PantallaConsulta';

const permiso = (accion: PermisoEfectivo['accion']): PermisoEfectivo => ({
  modulo: 'SEGUIMIENTO',
  accion,
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
});

const FILA = {
  id: 'd1',
  numero: 'SGD-2026-000101',
  categoria: 'ADMINISTRATIVO',
  tipo: { id: 't1', codigo: 'MEMO', nombre: 'Memorando' },
  asunto: 'Solicitud de revisión',
  estado: 'EN_TRAMITE',
  confidencial: false,
  etapaActual: null,
  areaActual: { codigo: 'LEG', nombre: 'Legal' },
  responsable: null,
  oficinaVenceEn: null,
  semaforo: 'VENCIDO',
  creadoEn: '2026-12-01T14:00:00Z',
};

function servir(acciones: PermisoEfectivo['accion'][], consultas: string[] = [], filas = [FILA]) {
  responderSesion(() =>
    HttpResponse.json({ datos: { ...perfil, permisos: acciones.map(permiso) } }),
  );
  servidor.use(
    http.get('*/api/v1/documentos/administrativos', ({ request }) => {
      consultas.push(new URL(request.url).search);
      return HttpResponse.json({
        datos: filas,
        paginacion: { pagina: 1, tamano: 25, total: 60, totalPaginas: 3 },
      });
    }),
    http.get('*/api/v1/documentos/administrativos/d1/seguimiento', () =>
      HttpResponse.json({
        datos: {
          documento: { id: 'd1', numero: FILA.numero, categoria: 'ADMINISTRATIVO' },
          estado: 'EN_TRAMITE',
          etapa: { id: 'e1', orden: 2, nombre: 'Revisión' },
          areaActual: { codigo: 'LEG', nombre: 'Legal' },
          conElRegistrador: false,
          responsables: [{ id: 'u2', nombreCompleto: 'Tomás Rey' }],
          oficinaVenceEn: null,
          semaforo: 'VENCIDO',
          tiempoEnOficina: { diasHabiles: 31, plazoDias: 30, porcentaje: 100 },
          pasada: 1,
          recorrido: [
            { orden: 1, nombre: 'Recepción', estado: 'completada' },
            { orden: 2, nombre: 'Revisión', estado: 'actual' },
          ],
        },
      }),
    ),
    http.get('*/api/v1/documentos/administrativos/d1/linea-tiempo', () =>
      HttpResponse.json({
        datos: [
          {
            ocurridoEn: '2026-12-01T14:00:00Z',
            clase: 'MOVIMIENTO',
            accion: 'REGISTRAR',
            usuario: { id: 'u1', nombreCompleto: 'Ana Pérez' },
            etapa: null,
            area: null,
            motivo: null,
            comentario: null,
          },
          {
            ocurridoEn: '2026-12-02T14:00:00Z',
            clase: 'EXPEDIENTE',
            accion: 'documento_expediente.vincular',
            usuario: null,
            etapa: null,
            area: null,
            motivo: null,
            comentario: null,
            expediente: { codigo: 'EXP-2026-000001', relacion: 'ANEXO' },
          },
        ],
      }),
    ),
  );
}

/** La consulta no lista nada hasta que se busca con al menos un criterio. */
const buscarPorNumero = (numero = '101') => {
  fireEvent.change(screen.getByLabelText('Número'), { target: { value: numero } });
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
};

describe('PantallaConsulta (BR-39, BR-62)', () => {
  it('no muestra documentos por omisión y exige un criterio para buscar', async () => {
    const consultas: string[] = [];
    servir(['VER'], consultas);
    montar(<PantallaConsulta />);
    expect(await screen.findByText(/Indique un criterio y pulse «Buscar»/)).toBeTruthy();
    expect(screen.queryByText('SGD-2026-000101')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    expect((await screen.findAllByText(/Indique al menos un criterio/)).length).toBeGreaterThan(0);
    expect(consultas).toHaveLength(0);
    buscarPorNumero();
    expect(await screen.findByText('SGD-2026-000101')).toBeTruthy();
    expect(consultas).toHaveLength(1);
  });

  it('TEC: lista los documentos con su semáforo y avisa si no hay resultados', async () => {
    servir(['VER']);
    montar(<PantallaConsulta />);
    buscarPorNumero();
    expect(await screen.findByText('SGD-2026-000101')).toBeTruthy();
    expect(screen.getAllByText('Vencido').length).toBeGreaterThan(1);
    expect(screen.getByText('Página 1 de 3')).toBeTruthy();
  });

  it('TEC: sin resultados lo dice', async () => {
    servir(['VER'], [], []);
    montar(<PantallaConsulta />);
    buscarPorNumero();
    expect(await screen.findByText('No hay documentos que coincidan.')).toBeTruthy();
  });

  it('TEC: los filtros viajan a la API y reinician la página', async () => {
    const consultas: string[] = [];
    servir(['VER'], consultas);
    montar(<PantallaConsulta />);
    buscarPorNumero();
    await screen.findByText('SGD-2026-000101');
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(consultas.at(-1)).toContain('pagina=2'));
    fireEvent.change(screen.getByLabelText('Número'), { target: { value: '000101' } });
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'DEVUELTO' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(consultas.at(-1)).toContain('numero=000101'));
    expect(consultas.at(-1)).toContain('estado=DEVUELTO');
    expect(consultas.at(-1)).toContain('pagina=1');
  });

  it('TEC: el seguimiento muestra el recorrido, quién responde y la línea de tiempo con los vínculos', async () => {
    servir(['VER']);
    montar(<PantallaConsulta />);
    buscarPorNumero();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Ver seguimiento de SGD-2026-000101' }),
    );
    expect(await screen.findByText(/Responde: Tomás Rey/)).toBeTruthy();
    expect(screen.getByText(/31 de 30 días hábiles/)).toBeTruthy();
    expect(screen.getByText(/2\. Revisión \(actual\)/)).toBeTruthy();
    expect(await screen.findByText(/Registrado · Ana Pérez/)).toBeTruthy();
    expect(screen.getByText(/EXP-2026-000001, ANEXO/)).toBeTruthy();
  });

  it('TEC: el botón de exportar exige SEGUIMIENTO · EXPORTAR', async () => {
    servir(['VER']);
    montar(<PantallaConsulta />);
    buscarPorNumero();
    await screen.findByText('SGD-2026-000101');
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull();
  });

  it('TEC: con el permiso de exportar ofrece el CSV', async () => {
    servir(['VER', 'EXPORTAR']);
    montar(<PantallaConsulta />);
    expect(await screen.findByRole('button', { name: 'Exportar CSV' })).toBeTruthy();
  });

  it('TEC: el error de la API se muestra', async () => {
    servir(['VER']);
    servidor.use(
      http.get('*/api/v1/documentos/administrativos', () =>
        HttpResponse.json(
          { error: { codigo: 'SIN_PERMISO', mensaje: 'Sin permiso', traceId: 't' } },
          { status: 403 },
        ),
      ),
    );
    montar(<PantallaConsulta />);
    buscarPorNumero();
    expect(await screen.findByText('Sin permiso')).toBeTruthy();
  });
});
