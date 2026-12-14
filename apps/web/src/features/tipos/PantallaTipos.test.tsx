import type { PermisoEfectivo } from '@sgd/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaTipos } from './PantallaTipos';

const permiso = (
  accion: PermisoEfectivo['accion'],
  categoria: PermisoEfectivo['categoria'] = null,
): PermisoEfectivo => ({
  modulo: 'TIPOS_CAMPOS',
  accion,
  categoria,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
});
const TODOS = [permiso('VER'), permiso('CREAR'), permiso('EDITAR')];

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
const SERV = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0201',
  tipoDocumentoId: OC.id,
  codigo: 'SERV',
  nombre: 'Servicios',
  activo: true,
};
const campo = (extra = {}) => ({
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0301',
  tipoDocumentoId: MEMO.id,
  clave: 'prioridad',
  etiqueta: 'Prioridad',
  tipoDato: 'texto',
  obligatorio: false,
  orden: 1,
  opciones: null,
  validacion: null,
  ayuda: null,
  activo: true,
  ...extra,
});

const regla = (extra = {}) => ({
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0401',
  tipoDocumentoId: MEMO.id,
  campo: 'asunto',
  metodo: 'ETIQUETA',
  etiqueta: 'Asunto:',
  patron: null,
  activo: true,
  ...extra,
});

function servir(permisos: PermisoEfectivo[], campos = [campo()]) {
  responderSesion(() => HttpResponse.json({ datos: { ...perfil, permisos } }));
  const enviados: { metodo: string; ruta: string; cuerpo: unknown }[] = [];
  const registrar = async (request: Request) => {
    const texto = await request.text();
    enviados.push({
      metodo: request.method,
      ruta: new URL(request.url).pathname,
      cuerpo: texto ? JSON.parse(texto) : undefined,
    });
  };
  servidor.use(
    http.get('*/api/v1/tipos-documento', () => HttpResponse.json({ datos: [MEMO, OC] })),
    http.get('*/api/v1/tipos-documento/:id/subtipos', () => HttpResponse.json({ datos: [SERV] })),
    http.get('*/api/v1/tipos-documento/:id/campos', () => HttpResponse.json({ datos: campos })),
    http.get('*/api/v1/tipos-documento/:id/reglas-extraccion', () =>
      HttpResponse.json({ datos: [regla()] }),
    ),
    http.post('*/api/v1/tipos-documento/:id/reglas-extraccion', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: regla() }, { status: 201 });
    }),
    http.patch('*/api/v1/tipos-documento/:id/reglas-extraccion/:reglaId', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: regla({ activo: false }) });
    }),
    http.post('*/api/v1/tipos-documento', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: MEMO }, { status: 201 });
    }),
    http.patch('*/api/v1/tipos-documento/:id', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: MEMO });
    }),
    http.post('*/api/v1/tipos-documento/:id/subtipos', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: SERV }, { status: 201 });
    }),
    http.patch('*/api/v1/tipos-documento/:id/subtipos/:subtipoId', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: SERV });
    }),
    http.post('*/api/v1/tipos-documento/:id/campos', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: campo() }, { status: 201 });
    }),
    http.patch('*/api/v1/tipos-documento/:id/campos/:campoId', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: campo() });
    }),
    http.put('*/api/v1/tipos-documento/:id/campos/orden', async ({ request }) => {
      await registrar(request);
      return HttpResponse.json({ datos: campos });
    }),
  );
  return enviados;
}

describe('PantallaTipos (docs/05 §5.10)', () => {
  it('BR-61: sin TIPOS_CAMPOS · VER avisa que no hay acceso', async () => {
    servir([]);
    montar(<PantallaTipos />);
    expect(await screen.findByText(/Sin acceso/)).toBeTruthy();
  });

  it('CA-TIP-01: lista los tipos por categoría y crea uno', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaTipos />);
    expect(await screen.findByText('MEMO', { selector: 'strong' })).toBeTruthy();
    expect(screen.getByText('ORDEN_COMPRA')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Código del tipo'), { target: { value: 'CIRC' } });
    fireEvent.change(screen.getByLabelText('Nombre del tipo'), { target: { value: 'Circular' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear tipo' }));
    await confirmarDialogo();

    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'POST',
        ruta: '/api/v1/tipos-documento',
        cuerpo: {
          categoria: 'ADMINISTRATIVO',
          codigo: 'CIRC',
          nombre: 'Circular',
          confidencialPorDefecto: false,
        },
      }),
    );
  });

  it('CA-TIP-12: un tipo de valor pide su clase de valor', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaTipos />);
    fireEvent.change(await screen.findByLabelText('Categoría'), { target: { value: 'VALOR' } });
    fireEvent.change(screen.getByLabelText('Código del tipo'), { target: { value: 'COB' } });
    fireEvent.change(screen.getByLabelText('Nombre del tipo'), { target: { value: 'Cobro' } });
    fireEvent.change(screen.getByLabelText('Clase de valor'), { target: { value: 'COBRO' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear tipo' }));
    await confirmarDialogo();

    await waitFor(() =>
      expect(enviados.find((e) => e.metodo === 'POST')?.cuerpo).toEqual({
        categoria: 'VALOR',
        codigo: 'COB',
        nombre: 'Cobro',
        confidencialPorDefecto: false,
        claseValor: 'COBRO',
      }),
    );
  });

  it('BR-63: solo ofrece crear tipos de la categoría que el permiso alcanza', async () => {
    servir([permiso('VER'), permiso('CREAR', 'VALOR')]);
    montar(<PantallaTipos />);
    const categoria = (await screen.findByLabelText('Categoría')) as HTMLSelectElement;
    expect([...categoria.options].map((o) => o.value)).toEqual(['VALOR']);
    expect(screen.queryByRole('button', { name: /Desactivar el tipo/ })).toBeNull();
  });

  it('CA-TIP-13: marca un tipo como confidencial por defecto', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaTipos />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver MEMO/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar como confidencial' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'PATCH',
        ruta: `/api/v1/tipos-documento/${MEMO.id}`,
        cuerpo: { confidencialPorDefecto: true },
      }),
    );
  });

  it('CA-TIP-03: los subtipos solo aparecen en un tipo de valor', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaTipos />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver MEMO/ }));
    expect(await screen.findByRole('heading', { name: 'Campos adicionales' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Subtipos' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Ver OC/ }));
    expect(await screen.findByText('SERV', { selector: 'strong' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Código del subtipo'), { target: { value: 'CONS' } });
    fireEvent.change(screen.getByLabelText('Nombre del subtipo'), {
      target: { value: 'Consumibles' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear subtipo' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'POST',
        ruta: `/api/v1/tipos-documento/${OC.id}/subtipos`,
        cuerpo: { codigo: 'CONS', nombre: 'Consumibles' },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Desactivar el subtipo SERV/ }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'PATCH',
        ruta: `/api/v1/tipos-documento/${OC.id}/subtipos/${SERV.id}`,
        cuerpo: { activo: false },
      }),
    );
  });

  it('CA-TIP-04: crea un campo obligatorio de lista con sus opciones', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaTipos />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver MEMO/ }));
    fireEvent.change(await screen.findByLabelText('Clave del campo'), {
      target: { value: 'forma_pago' },
    });
    fireEvent.change(screen.getByLabelText('Etiqueta del campo'), {
      target: { value: 'Forma de pago' },
    });
    fireEvent.change(screen.getByLabelText('Tipo de dato'), { target: { value: 'lista' } });
    fireEvent.change(screen.getByLabelText(/Opciones/), {
      target: { value: 'CHEQUE | Cheque\nEFECTIVO' },
    });
    fireEvent.click(screen.getByLabelText('Obligatorio'));
    fireEvent.click(screen.getByRole('button', { name: 'Crear campo' }));
    await confirmarDialogo();

    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'POST',
        ruta: `/api/v1/tipos-documento/${MEMO.id}/campos`,
        cuerpo: {
          clave: 'forma_pago',
          etiqueta: 'Forma de pago',
          tipoDato: 'lista',
          obligatorio: true,
          opciones: [
            { valor: 'CHEQUE', etiqueta: 'Cheque' },
            { valor: 'EFECTIVO', etiqueta: 'EFECTIVO' },
          ],
        },
      }),
    );
  });

  it('CA-TIP-09: un campo se desactiva, nunca se elimina, y se puede reordenar', async () => {
    const segundo = campo({ id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0302', clave: 'otro', orden: 2 });
    const enviados = servir(TODOS, [campo(), segundo]);
    montar(<PantallaTipos />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver MEMO/ }));
    expect(await screen.findByText('prioridad', { selector: 'code' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Eliminar/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Desactivar el campo prioridad/ }));

    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'PATCH',
        ruta: `/api/v1/tipos-documento/${MEMO.id}/campos/${campo().id}`,
        cuerpo: { activo: false },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Bajar el campo prioridad/ }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'PUT',
        ruta: `/api/v1/tipos-documento/${MEMO.id}/campos/orden`,
        cuerpo: { orden: [segundo.id, campo().id] },
      }),
    );
  });

  it('CA-TIP-06: muestra el error cuando la API rechaza la clave', async () => {
    servir(TODOS);
    servidor.use(
      http.post('*/api/v1/tipos-documento/:id/campos', () =>
        HttpResponse.json(
          {
            error: {
              codigo: 'RECURSO_DUPLICADO',
              mensaje: 'Ya existe un campo con la clave «prioridad» en este tipo.',
              traceId: 't',
            },
          },
          { status: 409 },
        ),
      ),
    );
    montar(<PantallaTipos />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver MEMO/ }));
    fireEvent.change(await screen.findByLabelText('Clave del campo'), {
      target: { value: 'prioridad' },
    });
    fireEvent.change(screen.getByLabelText('Etiqueta del campo'), {
      target: { value: 'Prioridad' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear campo' }));
    await confirmarDialogo();
    expect((await screen.findByRole('alert')).textContent).toContain('Ya existe un campo');
  });

  it('CA-EXT-01: define una regla por etiqueta y otra por patrón, solo en campos sin regla', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaTipos />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver MEMO/ }));
    expect(await screen.findByText('Asunto:', { selector: 'code' })).toBeTruthy();
    // «asunto» ya tiene regla: no se ofrece de nuevo; el campo adicional «prioridad» sí.
    const opciones = Array.from(
      (screen.getByLabelText('Campo de la regla') as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(opciones).toEqual(['remitente', 'destinatario', 'descripcion', 'prioridad']);

    fireEvent.change(screen.getByLabelText('Campo de la regla'), {
      target: { value: 'remitente' },
    });
    fireEvent.change(screen.getByLabelText('Etiqueta que precede al valor'), {
      target: { value: 'De:' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear regla' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'POST',
        ruta: `/api/v1/tipos-documento/${MEMO.id}/reglas-extraccion`,
        cuerpo: { campo: 'remitente', metodo: 'ETIQUETA', etiqueta: 'De:' },
      }),
    );

    fireEvent.change(screen.getByLabelText('Método de la regla'), { target: { value: 'PATRON' } });
    fireEvent.change(screen.getByLabelText('Patrón con un grupo de captura'), {
      target: { value: 'Descripción:\\s*(.+)' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear regla' }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'POST',
        ruta: `/api/v1/tipos-documento/${MEMO.id}/reglas-extraccion`,
        cuerpo: { campo: 'remitente', metodo: 'PATRON', patron: 'Descripción:\\s*(.+)' },
      }),
    );
  });

  it('CA-EXT-01: desactiva una regla sin borrarla y muestra el error de la API', async () => {
    const enviados = servir(TODOS);
    montar(<PantallaTipos />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver MEMO/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Desactivar la regla de asunto/ }));
    await confirmarDialogo();
    await waitFor(() =>
      expect(enviados).toContainEqual({
        metodo: 'PATCH',
        ruta: `/api/v1/tipos-documento/${MEMO.id}/reglas-extraccion/${regla().id}`,
        cuerpo: { activo: false },
      }),
    );
    expect(screen.queryByRole('button', { name: /Eliminar/ })).toBeNull();

    servidor.use(
      http.post('*/api/v1/tipos-documento/:id/reglas-extraccion', () =>
        HttpResponse.json(
          {
            error: {
              codigo: 'VALIDACION',
              mensaje: 'Los datos enviados no son válidos.',
              detalles: [
                { campo: 'patron', codigo: 'formato', mensaje: 'El patrón no es válido.' },
              ],
              traceId: 't',
            },
          },
          { status: 422 },
        ),
      ),
    );
    fireEvent.change(screen.getByLabelText('Etiqueta que precede al valor'), {
      target: { value: 'x' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Crear regla' }));
    await confirmarDialogo();
    expect((await screen.findByRole('alert')).textContent).toContain('no son válidos');
  });

  it('CA-EXT-01: sin TIPOS_CAMPOS · CREAR ni EDITAR las reglas son de solo lectura', async () => {
    servir([permiso('VER')]);
    montar(<PantallaTipos />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver MEMO/ }));
    expect(await screen.findByText('Asunto:', { selector: 'code' })).toBeTruthy();
    expect(screen.queryByLabelText('Campo de la regla')).toBeNull();
    expect(screen.queryByRole('button', { name: /Desactivar la regla/ })).toBeNull();
  });
});
