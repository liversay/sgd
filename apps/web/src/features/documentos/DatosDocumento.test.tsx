import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, montar } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { DatosDocumento } from './DatosDocumento';

const DOC = {
  id: 'd1',
  numero: 'SGD-2026-000101',
  categoria: 'ADMINISTRATIVO',
  tipo: { id: 't1', codigo: 'MEMO', nombre: 'Memorando' },
  descripcion: 'Detalle del memo',
  datosExtra: { prioridad: 'alta' },
  confidencial: false,
  pdfOrigenNombre: null,
  areaOrigen: { codigo: 'LEG', nombre: 'Legal' },
  areaActual: { codigo: 'LEG', nombre: 'Legal' },
  estado: 'DEVUELTO',
  accionesDisponibles: ['EDITAR'],
  creadoEn: '2026-12-01T14:00:00Z',
  creadoPor: { id: 'u1', nombreCompleto: 'Ana Pérez' },
  remitente: 'Dirección',
  destinatario: 'Legal',
  asunto: 'Revisión',
  expedientes: [{ id: 'x1', codigo: 'EXP-2026-000001', titulo: 'Alfa', relacion: 'ANEXO' }],
};
const base = (clave: string, etiqueta: string, tipoDato = 'texto') => ({
  clave,
  etiqueta,
  tipoDato,
  obligatorio: true,
});
const ESQUEMA = {
  tipo: { id: 't1', confidencialPorDefecto: false, tieneReglasExtraccion: false },
  camposBase: [
    base('remitente', 'De'),
    base('destinatario', 'Para'),
    base('asunto', 'Asunto'),
    base('descripcion', 'Descripción', 'texto_largo'),
  ],
  camposAdicionales: [
    {
      id: 'c1',
      clave: 'prioridad',
      etiqueta: 'Prioridad',
      tipoDato: 'texto',
      obligatorio: false,
      orden: 1,
      opciones: null,
      ayuda: null,
    },
  ],
  subtipos: [],
};

function servir(documento: object = DOC, enviados: unknown[] = []) {
  servidor.use(
    http.get('*/api/v1/documentos/administrativos/d1', () =>
      HttpResponse.json({ datos: documento }),
    ),
    http.get('*/api/v1/tipos-documento/t1/esquema-formulario', () =>
      HttpResponse.json({ datos: ESQUEMA }),
    ),
    http.patch('*/api/v1/documentos/administrativos/d1', async ({ request }) => {
      enviados.push(await request.json());
      return HttpResponse.json({ datos: documento });
    }),
  );
  return enviados;
}
const montarDatos = () => montar(<DatosDocumento categoria="ADMINISTRATIVO" id="d1" />);

describe('DatosDocumento (BR-52)', () => {
  it('TEC: muestra los datos con las etiquetas de los campos y sus expedientes', async () => {
    servir();
    montarDatos();
    expect(await screen.findByText('Detalle del memo')).toBeTruthy();
    expect(await screen.findByText('Prioridad')).toBeTruthy();
    expect(screen.getByText('EXP-2026-000001 · Alfa')).toBeTruthy();
    expect(screen.getByText('Registrado a mano')).toBeTruthy();
  });

  it('BR-52: corrige un documento devuelto, tras confirmar, y solo envía campos editables', async () => {
    const enviados = servir();
    montarDatos();
    fireEvent.click(await screen.findByRole('button', { name: 'Corregir datos' }));
    fireEvent.change(await screen.findByLabelText('Asunto'), { target: { value: 'Corregido' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar correcciones' }));
    await confirmarDialogo();
    await waitFor(() => expect(enviados).toHaveLength(1));
    expect(enviados[0]).toEqual({
      remitente: 'Dirección',
      destinatario: 'Legal',
      asunto: 'Corregido',
      descripcion: 'Detalle del memo',
      datosExtra: { prioridad: 'alta' },
      confidencial: false,
    });
    expect(
      await screen.findByText('Se guardaron las correcciones de SGD-2026-000101.'),
    ).toBeTruthy();
  });

  it('TEC: un campo obligatorio vacío aparece en el resumen de errores y no se envía', async () => {
    const enviados = servir();
    montarDatos();
    fireEvent.click(await screen.findByRole('button', { name: 'Corregir datos' }));
    fireEvent.change(await screen.findByLabelText('Asunto'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar correcciones' }));
    expect(await screen.findByRole('link', { name: 'Complete «Asunto»' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(enviados).toEqual([]);
  });

  it('BR-21: pide el esquema del documento y muestra en solo lectura los campos que el tipo ya no usa', async () => {
    const enviados: unknown[] = [];
    const pedidos: string[] = [];
    servir({ ...DOC, datosExtra: { prioridad: 'alta', lote: 'L-7' } }, enviados);
    servidor.use(
      http.get('*/api/v1/tipos-documento/t1/esquema-formulario', ({ request }) => {
        pedidos.push(new URL(request.url).searchParams.get('documentoId') ?? '');
        return HttpResponse.json({
          datos: {
            ...ESQUEMA,
            camposAdicionales: [
              ...ESQUEMA.camposAdicionales,
              {
                id: 'c2',
                clave: 'lote',
                etiqueta: 'Lote anterior',
                tipoDato: 'texto',
                obligatorio: true,
                orden: 2,
                opciones: null,
                ayuda: null,
                soloLectura: true,
              },
            ],
          },
        });
      }),
    );
    montarDatos();
    // El resumen ya muestra la etiqueta del campo inactivo, no su clave.
    expect(await screen.findByText('Lote anterior')).toBeTruthy();
    expect(pedidos).toContain('d1');

    fireEvent.click(await screen.findByRole('button', { name: 'Corregir datos' }));
    const historicos = await screen.findByRole('region', { name: 'Campos que el tipo ya no usa' });
    expect(historicos.textContent).toContain('L-7');
    expect(screen.queryByLabelText('Lote anterior')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar correcciones' }));
    await confirmarDialogo();
    await waitFor(() => expect(enviados).toHaveLength(1));
    // Obligatorio pero inactivo: no bloquea ni se envía.
    expect((enviados[0] as { datosExtra: unknown }).datosExtra).toEqual({ prioridad: 'alta' });
  });

  it('BR-52: sin la acción EDITAR no ofrece corregir', async () => {
    servir({ ...DOC, accionesDisponibles: [] });
    montarDatos();
    await screen.findByText('Detalle del memo');
    expect(screen.queryByRole('button', { name: 'Corregir datos' })).toBeNull();
  });
});
