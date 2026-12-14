import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaRegistro } from './PantallaRegistro';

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
  montar(<PantallaRegistro categoria="ADMINISTRATIVO" />);
  fireEvent.change(await screen.findByLabelText('Tipo'), { target: { value: MEMO.id } });
  await screen.findByLabelText('De');
};

describe('PantallaRegistro administrativo (BR-05, BR-10, BR-13, BR-18)', () => {
  it('TEC: sin permiso de registro muestra «Sin acceso»', async () => {
    servir([]);
    montar(<PantallaRegistro categoria="ADMINISTRATIVO" />);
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
    await confirmarDialogo();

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
    await confirmarDialogo();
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
    await confirmarDialogo();
    expect(await screen.findByText('El asunto es obligatorio.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Registrar' })).toBeTruthy();
  });
});

const CREAR_TERCERO: PermisoEfectivo = {
  modulo: 'ADMINISTRACION',
  accion: 'CREAR',
  categoria: 'VALOR',
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
};
const OC = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0201',
  categoria: 'VALOR',
  codigo: 'OC',
  nombre: 'Orden de compra',
  confidencialPorDefecto: false,
};
const CONT = {
  ...OC,
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0202',
  codigo: 'CONT',
  nombre: 'Contrato',
};
const PAPELERA = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0301',
  tipoIdentificacion: 'RUC',
  identificacion: 'RUC-100',
  razonSocial: 'Papelera Central S.A.',
  activo: true,
};
const SUBTIPOS = [
  { id: 'sub-bienes', codigo: 'BIENES', nombre: 'Bienes' },
  { id: 'sub-servicios', codigo: 'SERVICIOS', nombre: 'Servicios' },
];

function servirValor(permisos: PermisoEfectivo[]) {
  responderSesion(() => HttpResponse.json({ datos: { ...perfil, permisos } }));
  const enviados: unknown[] = [];
  servidor.use(
    http.get('*/api/v1/tipos-documento', () => HttpResponse.json({ datos: [OC, CONT] })),
    http.get('*/api/v1/tipos-documento/:id/esquema-formulario', () =>
      HttpResponse.json({
        datos: {
          tipo: { ...OC, claseValor: 'ORDEN_COMPRA', tieneReglasExtraccion: true },
          camposBase: [
            {
              clave: 'subtipoDocumentoId',
              etiqueta: 'Subtipo',
              tipoDato: 'lista',
              obligatorio: true,
            },
            { clave: 'monto', etiqueta: 'Monto (B/.)', tipoDato: 'decimal', obligatorio: true },
            {
              clave: 'terceroId',
              etiqueta: 'Proveedor / acreedor',
              tipoDato: 'lista',
              obligatorio: true,
            },
            {
              clave: 'fechaVencimiento',
              etiqueta: 'Fecha de vencimiento',
              tipoDato: 'fecha',
              obligatorio: false,
            },
            {
              clave: 'descripcion',
              etiqueta: 'Descripción',
              tipoDato: 'texto_largo',
              obligatorio: true,
            },
          ],
          camposAdicionales: [],
          subtipos: SUBTIPOS,
        },
      }),
    ),
    http.get('*/api/v1/terceros', () => HttpResponse.json({ datos: [PAPELERA] })),
    http.post('*/api/v1/documentos/valor/extraer', () =>
      HttpResponse.json({
        datos: {
          valores: { monto: '1500.00', terceroId: PAPELERA.id, descripcion: 'Resmas de papel' },
          camposNoEncontrados: ['subtipoDocumentoId'],
          observaciones: [],
          pdfOrigen: { nombre: 'oc.pdf', sha256: 'b'.repeat(64), firma: 'v1.f' },
        },
        advertencias: [],
      }),
    ),
    http.post('*/api/v1/documentos/valor', async ({ request }) => {
      enviados.push(await request.json());
      return HttpResponse.json(
        { datos: { id: 'v1', numero: 'SGD-2026-000082' }, advertencias: [] },
        { status: 201 },
      );
    }),
  );
  return enviados;
}

const abrirValor = async () => {
  montar(<PantallaRegistro categoria="VALOR" />);
  fireEvent.change(await screen.findByLabelText('Tipo'), { target: { value: OC.id } });
  await screen.findByLabelText('Subtipo');
};

describe('PantallaRegistro de valor (BR-10, BR-14 a BR-17)', () => {
  it('TEC: el formulario de valor tiene sus campos y no los administrativos ni una moneda (BR-10, BR-14, BR-16)', async () => {
    servirValor([REGISTRAR]);
    await abrirValor();
    for (const etiqueta of [
      'Subtipo',
      'Monto (B/.)',
      'Proveedor / acreedor',
      /^Fecha de vencimiento/,
      'Descripción',
    ]) {
      expect(screen.getByLabelText(etiqueta)).toBeTruthy();
    }
    expect(screen.getByLabelText(/Cargar un PDF/)).toBeTruthy();
    for (const ausente of [/^De$/, /^Para$/, /^Asunto$/, /Moneda/]) {
      expect(screen.queryByText(ausente)).toBeNull();
    }
    const tipos = screen.getByLabelText('Tipo').querySelectorAll('option');
    expect([...tipos].map((o) => o.textContent)).toEqual(
      expect.arrayContaining(['OC · Orden de compra', 'CONT · Contrato']),
    );
    expect(screen.queryByText(/MEMO/)).toBeNull();
  });

  it('TEC: solo ofrece los subtipos del tipo elegido (BR-15)', async () => {
    servirValor([REGISTRAR]);
    await abrirValor();
    const opciones = [...screen.getByLabelText('Subtipo').querySelectorAll('option')].map(
      (o) => o.textContent,
    );
    expect(opciones).toEqual(['Elija un subtipo…', 'BIENES · Bienes', 'SERVICIOS · Servicios']);
  });

  it('TEC: registra una orden de compra y muestra su número (BR-01, BR-14, BR-16, BR-17)', async () => {
    const enviados = servirValor([REGISTRAR]);
    await abrirValor();
    fireEvent.change(screen.getByLabelText('Subtipo'), { target: { value: 'sub-bienes' } });
    fireEvent.change(screen.getByLabelText('Monto (B/.)'), { target: { value: '1500.00' } });
    fireEvent.change(await screen.findByLabelText('Proveedor / acreedor'), {
      target: { value: PAPELERA.id },
    });
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Resmas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await confirmarDialogo();

    expect(await screen.findByText('SGD-2026-000082')).toBeTruthy();
    expect(enviados).toEqual([
      {
        tipoDocumentoId: OC.id,
        subtipoDocumentoId: 'sub-bienes',
        monto: '1500.00',
        terceroId: PAPELERA.id,
        descripcion: 'Resmas',
        datosExtra: {},
        confidencial: false,
      },
    ]);
  });

  it('TEC: con ADMINISTRACION · CREAR · VALOR se crea el tercero desde el registro (BR-17, BR-60)', async () => {
    const enviados = servirValor([REGISTRAR, CREAR_TERCERO]);
    await abrirValor();
    fireEvent.change(screen.getByLabelText('Subtipo'), { target: { value: 'sub-servicios' } });
    fireEvent.change(screen.getByLabelText('Monto (B/.)'), { target: { value: '300' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Crear tercero' }));
    fireEvent.change(screen.getByLabelText('Identificación'), { target: { value: 'RUC-400' } });
    fireEvent.change(screen.getByLabelText('Razón social'), { target: { value: 'Imprenta Sur' } });
    fireEvent.change(screen.getByLabelText('Descripción'), { target: { value: 'Tarjetas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await confirmarDialogo();

    await screen.findByText('SGD-2026-000082');
    expect(enviados[0]).toMatchObject({
      tercero: {
        tipoIdentificacion: 'RUC',
        identificacion: 'RUC-400',
        razonSocial: 'Imprenta Sur',
      },
    });
    expect(enviados[0]).not.toHaveProperty('terceroId');
  });

  it('TEC: sin ese permiso no se ofrece «Crear tercero» (BR-17, BR-61)', async () => {
    servirValor([REGISTRAR, { ...CREAR_TERCERO, categoria: 'ADMINISTRATIVO' }]);
    await abrirValor();
    await screen.findByLabelText('Proveedor / acreedor');
    expect(screen.queryByRole('button', { name: 'Crear tercero' })).toBeNull();
  });

  it('TEC: un PDF prellena monto y proveedor, y la fecha de vencimiento se envía si se indica (BR-14, BR-25)', async () => {
    const enviados = servirValor([REGISTRAR]);
    await abrirValor();
    const archivo = new File(['%PDF-1.4'], 'oc.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/Cargar un PDF/), { target: { files: [archivo] } });
    await waitFor(() =>
      expect((screen.getByLabelText('Monto (B/.)') as HTMLInputElement).value).toBe('1,500.00'),
    );
    expect(await screen.findByText(/No se encontró: subtipoDocumentoId/)).toBeTruthy();
    expect((screen.getByLabelText('Proveedor / acreedor') as HTMLSelectElement).value).toBe(
      PAPELERA.id,
    );
    fireEvent.change(screen.getByLabelText('Subtipo'), { target: { value: 'sub-bienes' } });
    fireEvent.change(screen.getByLabelText(/^Fecha de vencimiento/), {
      target: { value: '2027-12-31' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await confirmarDialogo();
    await screen.findByText('SGD-2026-000082');
    expect(enviados[0]).toMatchObject({
      fechaVencimiento: '2027-12-31',
      pdfOrigen: { nombre: 'oc.pdf' },
    });
  });
});
