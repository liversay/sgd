import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaTipos } from './PantallaTipos';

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
const VER_TIPOS = permiso('TIPOS_CAMPOS', 'VER');
const VER_ADMIN = permiso('ADMINISTRACION', 'VER');
const CONFIGURAR = permiso('ADMINISTRACION', 'CONFIGURAR');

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
const OC = {
  ...MEMO,
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0102',
  categoria: 'VALOR',
  codigo: 'OC',
  claseValor: 'ORDEN_COMPRA',
  nombre: 'Orden de compra',
};
const LEG = {
  id: 'a1',
  codigo: 'LEG',
  nombre: 'Legal',
  areaPadreId: null,
  jefeUsuarioId: null,
  activo: true,
};
const GER = { ...LEG, id: 'a2', codigo: 'GER', nombre: 'Gerencia' };
const REVISOR = { id: 'r1', codigo: 'REVISOR', nombre: 'Revisor', activo: true };
const APROBADOR = { ...REVISOR, id: 'r2', codigo: 'APROBADOR', nombre: 'Aprobador' };

const flujoV1 = {
  id: 'f1',
  tipoDocumentoId: MEMO.id,
  version: 1,
  vigente: true,
  creadoEn: '2026-12-14T14:00:00Z',
  etapas: [
    {
      id: 'e1',
      orden: 1,
      nombre: 'Revisión',
      areaId: 'a1',
      rolId: 'r1',
      requiereComentario: true,
      camposRequeridos: ['asunto'],
      esAdicional: false,
    },
  ],
  umbrales: [],
};

function servir(permisos: PermisoEfectivo[], vigente: unknown = flujoV1) {
  responderSesion(() => HttpResponse.json({ datos: { ...perfil, permisos } }));
  const publicados: unknown[] = [];
  servidor.use(
    http.get('*/api/v1/tipos-documento', () => HttpResponse.json({ datos: [MEMO, OC] })),
    http.get('*/api/v1/tipos-documento/:id/subtipos', () => HttpResponse.json({ datos: [] })),
    http.get('*/api/v1/tipos-documento/:id/campos', () => HttpResponse.json({ datos: [] })),
    http.get('*/api/v1/tipos-documento/:id/reglas-extraccion', () =>
      HttpResponse.json({ datos: [] }),
    ),
    http.get('*/api/v1/areas', () => HttpResponse.json({ datos: [LEG, GER] })),
    http.get('*/api/v1/roles', () => HttpResponse.json({ datos: [REVISOR, APROBADOR] })),
    http.get('*/api/v1/tipos-documento/:id/flujos/vigente', () =>
      vigente
        ? HttpResponse.json({
            datos: vigente,
            advertencias: [
              {
                codigo: 'ETAPA_SIN_USUARIOS',
                regla: 'BR-43',
                etapaOrden: 1,
                mensaje: 'La etapa 1 no tiene usuarios activos con el rol REVISOR en LEG',
              },
            ],
          })
        : HttpResponse.json(
            { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No hay flujo.', traceId: 't' } },
            { status: 404 },
          ),
    ),
    http.post('*/api/v1/tipos-documento/:id/flujos', async ({ request }) => {
      publicados.push(await request.json());
      return HttpResponse.json(
        {
          datos: { ...flujoV1, version: 2 },
          advertencias: [
            {
              codigo: 'OFICINA_INACTIVA',
              regla: 'BR-43',
              etapaOrden: 2,
              mensaje: 'Oficina inactiva',
            },
          ],
        },
        { status: 201 },
      );
    }),
  );
  return publicados;
}

const abrir = async (nombre: string) => {
  montar(<PantallaTipos />);
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(nombre) }));
  await screen.findByRole('heading', { name: 'Flujo' });
};

describe('SeccionFlujo (BR-30, BR-31, BR-38, BR-43)', () => {
  it('TEC: muestra la versión vigente con sus etapas y sus advertencias (BR-30, BR-43)', async () => {
    servir([VER_TIPOS, VER_ADMIN]);
    await abrir('MEMO');
    expect(await screen.findByText(/Versión vigente:/)).toBeTruthy();
    expect(screen.getByText(/1\. Revisión · LEG/)).toBeTruthy();
    expect(screen.getByText(/exige comentario/)).toBeTruthy();
    expect(screen.getByText(/Advertencia: La etapa 1 no tiene usuarios activos/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /versión nueva/ })).toBeNull();
  });

  it('TEC: sin permiso de administración no se muestra el flujo', async () => {
    servir([VER_TIPOS]);
    montar(<PantallaTipos />);
    fireEvent.click(await screen.findByRole('button', { name: /MEMO/ }));
    await screen.findByRole('heading', { name: /MEMO · Memorando/ });
    expect(screen.queryByRole('heading', { name: 'Flujo' })).toBeNull();
  });

  it('TEC: un tipo sin flujo lo avisa y deja configurarlo (BR-30)', async () => {
    const publicados = servir([VER_TIPOS, VER_ADMIN, CONFIGURAR], null);
    await abrir('MEMO');
    expect(await screen.findByText(/no tiene un flujo vigente/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Configurar el flujo' }));
    fireEvent.change(screen.getByLabelText('Nombre de la etapa 1'), {
      target: { value: 'Revisión' },
    });
    fireEvent.change(await screen.findByLabelText('Oficina de la etapa 1'), {
      target: { value: 'a1' },
    });
    fireEvent.change(await screen.findByLabelText('Rol de la etapa 1'), {
      target: { value: 'r1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar versión' }));
    await confirmarDialogo();
    expect(await screen.findByText('Oficina inactiva')).toBeTruthy();
    expect(publicados).toEqual([
      {
        etapas: [
          {
            orden: 1,
            nombre: 'Revisión',
            areaId: 'a1',
            rolId: 'r1',
            requiereComentario: false,
            camposRequeridos: [],
            esAdicional: false,
          },
        ],
        umbrales: [],
      },
    ]);
  });

  it('TEC: una versión nueva parte de la vigente, reordena y agrega etapas (BR-31)', async () => {
    const publicados = servir([VER_TIPOS, VER_ADMIN, CONFIGURAR]);
    await abrir('MEMO');
    fireEvent.click(await screen.findByRole('button', { name: 'Publicar una versión nueva' }));
    expect((screen.getByLabelText('Nombre de la etapa 1') as HTMLInputElement).value).toBe(
      'Revisión',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Agregar etapa' }));
    fireEvent.change(screen.getByLabelText('Nombre de la etapa 2'), {
      target: { value: 'Aprobación' },
    });
    fireEvent.change(screen.getByLabelText('Oficina de la etapa 2'), { target: { value: 'a2' } });
    fireEvent.change(screen.getByLabelText('Rol de la etapa 2'), { target: { value: 'r2' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Subir' })[1]!);
    expect((screen.getByLabelText('Nombre de la etapa 1') as HTMLInputElement).value).toBe(
      'Aprobación',
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Quitar' })[0]!);
    expect(screen.queryByLabelText('Nombre de la etapa 2')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByLabelText('Nombre de la etapa 1')).toBeNull();
    expect(publicados).toEqual([]);
  });

  it('TEC: en un tipo de valor una etapa adicional lleva su umbral de monto (BR-38)', async () => {
    const publicados = servir([VER_TIPOS, VER_ADMIN, CONFIGURAR], null);
    await abrir('OC');
    fireEvent.click(await screen.findByRole('button', { name: 'Configurar el flujo' }));
    fireEvent.change(screen.getByLabelText('Nombre de la etapa 1'), {
      target: { value: 'Revisión' },
    });
    fireEvent.change(await screen.findByLabelText('Oficina de la etapa 1'), {
      target: { value: 'a1' },
    });
    fireEvent.change(await screen.findByLabelText('Rol de la etapa 1'), {
      target: { value: 'r1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar etapa' }));
    fireEvent.change(screen.getByLabelText('Nombre de la etapa 2'), {
      target: { value: 'Gerencia' },
    });
    fireEvent.change(screen.getByLabelText('Oficina de la etapa 2'), { target: { value: 'a2' } });
    fireEvent.change(screen.getByLabelText('Rol de la etapa 2'), { target: { value: 'r2' } });
    fireEvent.click(screen.getAllByLabelText('Adicional por monto')[1]!);
    fireEvent.change(screen.getByLabelText('Monto desde de la etapa 2'), {
      target: { value: '10000' },
    });
    fireEvent.change(screen.getByLabelText(/^Campos requeridos de la etapa 2/), {
      target: { value: 'monto, tercero_id' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar versión' }));
    await confirmarDialogo();
    await screen.findByText('Oficina inactiva');
    expect(publicados[0]).toMatchObject({
      etapas: [
        { esAdicional: false },
        { esAdicional: true, camposRequeridos: ['monto', 'tercero_id'] },
      ],
      umbrales: [{ montoDesde: '10000', etapaOrden: 2 }],
    });
  });

  it('TEC: un error de la API se muestra y el editor sigue abierto', async () => {
    servir([VER_TIPOS, VER_ADMIN, CONFIGURAR], null);
    servidor.use(
      http.post('*/api/v1/tipos-documento/:id/flujos', () =>
        HttpResponse.json(
          {
            error: {
              codigo: 'VALIDACION',
              mensaje: 'Hay campos con errores.',
              detalles: [{ campo: 'etapas', codigo: 'orden', mensaje: 'El orden es consecutivo.' }],
              traceId: 't',
            },
          },
          { status: 422 },
        ),
      ),
    );
    await abrir('MEMO');
    fireEvent.click(await screen.findByRole('button', { name: 'Configurar el flujo' }));
    fireEvent.change(screen.getByLabelText('Nombre de la etapa 1'), { target: { value: 'R' } });
    fireEvent.change(await screen.findByLabelText('Oficina de la etapa 1'), {
      target: { value: 'a1' },
    });
    fireEvent.change(await screen.findByLabelText('Rol de la etapa 1'), {
      target: { value: 'r1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar versión' }));
    await confirmarDialogo();
    expect(await screen.findByText('El orden es consecutivo.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Publicar versión' })).toBeTruthy();
  });
});
