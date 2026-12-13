import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaRegistroAdministrativo } from './PantallaRegistroAdministrativo';

const REGISTRAR: PermisoEfectivo = {
  modulo: 'REGISTRO',
  accion: 'CREAR',
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
};
const MEMO = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0101',
  categoria: 'ADMINISTRATIVO',
  codigo: 'MEMO',
  nombre: 'Memorando',
  confidencialPorDefecto: false,
};
const OFI = {
  ...MEMO,
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0102',
  codigo: 'OFI',
  nombre: 'Oficio',
};
const esquema = (tipo = MEMO, extra = {}) => ({
  tipo: { ...tipo, claseValor: null, tieneReglasExtraccion: true, ...extra },
  camposBase: [
    { clave: 'remitente', etiqueta: 'De', tipoDato: 'texto', obligatorio: true },
    { clave: 'destinatario', etiqueta: 'Para', tipoDato: 'texto', obligatorio: true },
    { clave: 'asunto', etiqueta: 'Asunto', tipoDato: 'texto', obligatorio: true },
    { clave: 'descripcion', etiqueta: 'Descripción', tipoDato: 'texto_largo', obligatorio: true },
  ],
  camposAdicionales: [
    {
      id: 'c1',
      clave: 'prioridad',
      etiqueta: 'Prioridad',
      tipoDato: 'lista',
      obligatorio: true,
      orden: 1,
      opciones: [
        { valor: 'alta', etiqueta: 'Alta' },
        { valor: 'media', etiqueta: 'Media' },
      ],
      ayuda: null,
    },
  ],
  subtipos: [],
});

function servir(permisos: PermisoEfectivo[], opciones: { confidencial?: boolean } = {}) {
  responderSesion(() => HttpResponse.json({ datos: { ...perfil, permisos } }));
  const enviados: { ruta: string; cuerpo: unknown }[] = [];
  servidor.use(
    http.get('*/api/v1/tipos-documento', () => HttpResponse.json({ datos: [MEMO, OFI] })),
    http.get('*/api/v1/tipos-documento/:id/esquema-formulario', () =>
      HttpResponse.json({
        datos: esquema(MEMO, { confidencialPorDefecto: opciones.confidencial ?? false }),
      }),
    ),
    http.post('*/api/v1/documentos/administrativos/extraer', () =>
      HttpResponse.json({
        datos: {
          valores: {
            remitente: 'Dirección General',
            destinatario: 'Legal',
            asunto: 'Revisión de contrato',
            descripcion: 'Solicita revisión',
          },
          camposNoEncontrados: ['datosExtra.prioridad'],
          observaciones: [],
          pdfOrigen: { nombre: 'memo-dg.pdf', sha256: 'a'.repeat(64), firma: 'v1.f' },
        },
        advertencias: ['Posible duplicado: el PDF ya originó SGD-2026-000090'],
      }),
    ),
    http.post('*/api/v1/documentos/administrativos', async ({ request }) => {
      enviados.push({ ruta: new URL(request.url).pathname, cuerpo: await request.json() });
      return HttpResponse.json(
        { datos: { id: 'd1', numero: 'SGD-2026-000001' }, advertencias: [] },
        { status: 201 },
      );
    }),
  );
  return enviados;
}

const abrir = async () => {
  montar(<PantallaRegistroAdministrativo />);
  fireEvent.change(await screen.findByLabelText('Tipo'), { target: { value: MEMO.id } });
  await screen.findByLabelText('De');
};

describe('PantallaRegistroAdministrativo (BR-05, BR-10, BR-13, BR-18)', () => {
  it('TEC: sin permiso de registro muestra «Sin acceso»', async () => {
    servir([]);
    montar(<PantallaRegistroAdministrativo />);
    expect(await screen.findByText(/Sin acceso/)).toBeTruthy();
  });

  it('TEC: el formulario muestra los campos base y adicionales, sin campos de valor (BR-10, BR-13)', async () => {
    servir([REGISTRAR]);
    await abrir();
    for (const etiqueta of ['De', 'Para', 'Asunto', 'Descripción', 'Prioridad']) {
      expect(screen.getByLabelText(etiqueta)).toBeTruthy();
    }
    expect(screen.getByLabelText(/Cargar un PDF/)).toBeTruthy();
    for (const ausente of [/Subtipo/, /Monto/, /Proveedor/]) {
      expect(screen.queryByText(ausente)).toBeNull();
    }
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(
      expect.arrayContaining(['MEMO · Memorando', 'OFI · Oficio']),
    );
  });

  it('TEC: registra a mano y muestra el número asignado (BR-01, BR-32)', async () => {
    const enviados = servir([REGISTRAR]);
    await abrir();
    fireEvent.change(screen.getByLabelText('De'), { target: { value: 'Dirección General' } });
    fireEvent.change(screen.getByLabelText('Para'), { target: { value: 'Legal' } });
    fireEvent.change(screen.getByLabelText('Asunto'), { target: { value: 'Revisión' } });
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Detalle' } });
    fireEvent.change(screen.getByLabelText('Prioridad'), { target: { value: 'alta' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));

    expect(await screen.findByText('SGD-2026-000001')).toBeTruthy();
    expect(enviados).toEqual([
      {
        ruta: '/api/v1/documentos/administrativos',
        cuerpo: {
          tipoDocumentoId: MEMO.id,
          remitente: 'Dirección General',
          destinatario: 'Legal',
          asunto: 'Revisión',
          descripcion: 'Detalle',
          datosExtra: { prioridad: 'alta' },
          confidencial: false,
        },
      },
    ]);
  });

  it('TEC: un PDF prellena el formulario, avisa del duplicado y se envía su origen (BR-06, BR-07)', async () => {
    const enviados = servir([REGISTRAR]);
    await abrir();
    const archivo = new File(['%PDF-1.4'], 'memo-dg.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/Cargar un PDF/), { target: { files: [archivo] } });

    await waitFor(() =>
      expect((screen.getByLabelText('De') as HTMLInputElement).value).toBe('Dirección General'),
    );
    expect((screen.getByLabelText('Asunto') as HTMLInputElement).value).toBe(
      'Revisión de contrato',
    );
    expect(await screen.findByText(/el PDF ya originó SGD-2026-000090/)).toBeTruthy();
    expect(screen.getByText(/No se encontró: datosExtra.prioridad/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Prioridad'), { target: { value: 'media' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await screen.findByText('SGD-2026-000001');
    expect(enviados[0]!.cuerpo).toMatchObject({
      datosExtra: { prioridad: 'media' },
      pdfOrigen: { nombre: 'memo-dg.pdf', sha256: 'a'.repeat(64) },
    });
  });

  it('TEC: el tipo confidencial por defecto marca la casilla y no se puede quitar (BR-08)', async () => {
    servir([REGISTRAR], { confidencial: true });
    await abrir();
    const casilla = screen.getByLabelText(/Confidencial/) as HTMLInputElement;
    expect(casilla.checked).toBe(true);
    expect(casilla.disabled).toBe(true);
  });

  it('TEC: un error de la API se muestra y el formulario sigue abierto', async () => {
    servir([REGISTRAR]);
    servidor.use(
      http.post('*/api/v1/documentos/administrativos', () =>
        HttpResponse.json(
          {
            error: {
              codigo: 'VALIDACION',
              mensaje: 'Hay campos con errores.',
              detalles: [
                { campo: 'asunto', codigo: 'requerido', mensaje: 'El asunto es obligatorio.' },
              ],
              traceId: 't',
            },
          },
          { status: 422 },
        ),
      ),
    );
    await abrir();
    for (const [etiqueta, valor] of [
      ['De', 'a'],
      ['Para', 'b'],
      ['Asunto', 'c'],
      ['Descripción', 'd'],
      ['Prioridad', 'alta'],
    ] as const) {
      fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    expect(await screen.findByText('El asunto es obligatorio.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Registrar' })).toBeTruthy();
  });
});
