import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONTRASENA,
  ORIGEN,
  cookieDe,
  correoNuevo,
  crearCuenta,
  iniciarSesion,
  prepararApi,
} from './auth-prueba.js';
import { consultar, crearBaseDeWorker } from './entorno.js';
import { ifMatch } from './version.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
let admin: { id: string; cookie: string };

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
  admin = await entrar('ADMIN');
});
afterAll(async () => {
  await api?.cerrar();
});

async function entrar(...roles: string[]) {
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  for (const codigo of roles) {
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) SELECT '${id}', id FROM rol WHERE codigo = '${codigo}'`,
    );
  }
  return { id, cookie: cookieDe(await iniciarSesion(api.app, email, CONTRASENA)) };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Suelta = Omit<Response, 'json'> & { json(): Promise<any> };
async function llamar(
  cookie: string,
  metodo: string,
  ruta: string,
  cuerpo?: unknown,
): Promise<Suelta> {
  return api.app.request(`/api/v1${ruta}`, {
    method: metodo,
    headers: {
      Cookie: cookie,
      Origin: ORIGEN,
      'Content-Type': 'application/json',
      ...(await ifMatch(base.urlApp, metodo, ruta)),
    },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
}
const eventos = (accion: string) =>
  consultar(
    base.urlApp,
    `SELECT usuario_id, entidad_id, antes, despues FROM bitacora WHERE accion = '${accion}' ORDER BY id`,
  );

let sufijo = 0;
const codigoNuevo = () =>
  `T${Date.now().toString(36).toUpperCase()}${(sufijo++).toString(36).toUpperCase()}`.slice(0, 20);
async function crearTipo(extra: Record<string, unknown> = {}) {
  const r = await llamar(admin.cookie, 'POST', '/tipos-documento', {
    categoria: 'ADMINISTRATIVO',
    codigo: codigoNuevo(),
    nombre: 'Tipo de prueba',
    confidencialPorDefecto: false,
    ...extra,
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos as { id: string; codigo: string; categoria: string };
}
const campoNuevo = (extra = {}) => ({
  clave: 'numero_externo',
  etiqueta: 'N.º de oficio externo',
  tipoDato: 'texto',
  obligatorio: true,
  orden: 1,
  ...extra,
});

describe('tipos de documento (BR-10, BR-11, BR-24, BR-63)', () => {
  it('CA-TIP-01: el administrador crea un tipo en su categoría y queda en la bitácora', async () => {
    const tipo = await crearTipo({ codigo: 'CIRC', nombre: 'Circular' });
    expect(tipo).toMatchObject({ codigo: 'CIRC', categoria: 'ADMINISTRATIVO' });

    const administrativos = await (
      await llamar(admin.cookie, 'GET', '/tipos-documento?categoria=ADMINISTRATIVO&activo=true')
    ).json();
    expect(administrativos.datos.map((t: { codigo: string }) => t.codigo)).toContain('CIRC');
    const valor = await (
      await llamar(admin.cookie, 'GET', '/tipos-documento?categoria=VALOR')
    ).json();
    expect(valor.datos.map((t: { codigo: string }) => t.codigo)).not.toContain('CIRC');
    expect((await eventos('tipo.crear')).at(-1)).toMatchObject({
      usuario_id: admin.id,
      entidad_id: tipo.id,
    });
  });

  it('CA-TIP-01: un código repetido responde 409 y un tipo mal formado, 422', async () => {
    const tipo = await crearTipo();
    const repetido = await llamar(admin.cookie, 'POST', '/tipos-documento', {
      categoria: 'ADMINISTRATIVO',
      codigo: tipo.codigo.toLowerCase(),
      nombre: 'Repetido',
      confidencialPorDefecto: false,
    });
    expect(repetido.status).toBe(409);
    expect((await repetido.json()).error.codigo).toBe('RECURSO_DUPLICADO');
    const malo = await llamar(admin.cookie, 'POST', '/tipos-documento', { codigo: 'X' });
    expect(malo.status).toBe(422);
  });

  it('CA-TIP-02: la categoría de un tipo no cambia (BR-12)', async () => {
    const tipo = await crearTipo({ codigo: codigoNuevo() });
    const r = await llamar(admin.cookie, 'PATCH', `/tipos-documento/${tipo.id}`, {
      categoria: 'VALOR',
    });
    expect(r.status).toBe(422);
    const { datos } = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${tipo.id}`)
    ).json();
    expect(datos.categoria).toBe('ADMINISTRATIVO');
  });

  it('CA-TIP-12: un tipo de valor declara su clase; sin ella o con una desconocida se rechaza', async () => {
    const cobro = await crearTipo({ categoria: 'VALOR', claseValor: 'COBRO' });
    const [fila] = await consultar(
      base.urlApp,
      `SELECT clase_valor FROM tipo_documento WHERE id = '${cobro.id}'`,
    );
    expect(fila!.clase_valor).toBe('COBRO');
    for (const claseValor of [undefined, 'DONACION']) {
      const r = await llamar(admin.cookie, 'POST', '/tipos-documento', {
        categoria: 'VALOR',
        codigo: codigoNuevo(),
        nombre: 'Factura',
        confidencialPorDefecto: false,
        claseValor,
      });
      expect(r.status).toBe(422);
    }
    expect((await eventos('tipo.crear')).some((e) => e.entidad_id === cobro.id)).toBe(true);
  });

  it('CA-TIP-12: la base impide un tipo de valor sin clase y uno administrativo con clase', async () => {
    for (const [categoria, clase] of [
      ['VALOR', 'NULL'],
      ['ADMINISTRATIVO', `'COBRO'`],
    ] as const) {
      await expect(
        consultar(
          base.urlOwner,
          `INSERT INTO tipo_documento (id, categoria, codigo, nombre, clase_valor) VALUES (gen_random_uuid(), '${categoria}', 'RAW${categoria.slice(0, 1)}', 'Crudo', ${clase})`,
        ),
      ).rejects.toMatchObject({ code: '23514' });
    }
  });

  it('CA-TIP-13: marcar un tipo confidencial por defecto deja antes y después (BR-08)', async () => {
    const ofi = await crearTipo();
    const r = await llamar(admin.cookie, 'PATCH', `/tipos-documento/${ofi.id}`, {
      confidencialPorDefecto: true,
    });
    expect(r.status).toBe(200);
    const evento = (await eventos('tipo.editar')).find((e) => e.entidad_id === ofi.id)!;
    expect(evento.antes).toMatchObject({ confidencialPorDefecto: false });
    expect(evento.despues).toMatchObject({ confidencialPorDefecto: true });
  });

  it('CA-TIP-11: un tipo desactivado sale de los activos y conserva su detalle', async () => {
    const tipo = await crearTipo();
    expect(
      (await llamar(admin.cookie, 'PATCH', `/tipos-documento/${tipo.id}`, { activo: false }))
        .status,
    ).toBe(200);
    const activos = await (
      await llamar(admin.cookie, 'GET', '/tipos-documento?activo=true')
    ).json();
    expect(activos.datos.map((t: { id: string }) => t.id)).not.toContain(tipo.id);
    expect((await llamar(admin.cookie, 'GET', `/tipos-documento/${tipo.id}`)).status).toBe(200);
    expect((await eventos('tipo.desactivar')).some((e) => e.entidad_id === tipo.id)).toBe(true);
  });
});

describe('subtipos (BR-15, BR-23)', () => {
  it('CA-TIP-03: un subtipo solo se crea en un tipo de valor', async () => {
    const memo = await crearTipo();
    const rechazado = await llamar(admin.cookie, 'POST', `/tipos-documento/${memo.id}/subtipos`, {
      codigo: 'URGENTE',
      nombre: 'Urgente',
    });
    expect(rechazado.status).toBe(422);
    expect((await rechazado.json()).error).toMatchObject({
      codigo: 'REGLA_NEGOCIO',
      regla: 'BR-15',
    });

    const oc = await crearTipo({ categoria: 'VALOR', claseValor: 'ORDEN_COMPRA' });
    const creado = await llamar(admin.cookie, 'POST', `/tipos-documento/${oc.id}/subtipos`, {
      codigo: 'CONSUMIBLES',
      nombre: 'Consumibles',
    });
    expect(creado.status).toBe(201);
    const lista = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${oc.id}/subtipos`)
    ).json();
    expect(lista.datos).toHaveLength(1);
    const repetido = await llamar(admin.cookie, 'POST', `/tipos-documento/${oc.id}/subtipos`, {
      codigo: 'CONSUMIBLES',
      nombre: 'Otra vez',
    });
    expect(repetido.status).toBe(409);
  });

  it('CA-TIP-11: desactivar un subtipo queda auditado y un subtipo ajeno responde 404', async () => {
    const oc = await crearTipo({ categoria: 'VALOR', claseValor: 'ORDEN_COMPRA' });
    const otro = await crearTipo({ categoria: 'VALOR', claseValor: 'OTRO' });
    const { datos } = await (
      await llamar(admin.cookie, 'POST', `/tipos-documento/${oc.id}/subtipos`, {
        codigo: 'SERV',
        nombre: 'Servicios',
      })
    ).json();
    expect(
      (
        await llamar(admin.cookie, 'PATCH', `/tipos-documento/${otro.id}/subtipos/${datos.id}`, {
          activo: false,
        })
      ).status,
    ).toBe(404);
    const r = await llamar(
      admin.cookie,
      'PATCH',
      `/tipos-documento/${oc.id}/subtipos/${datos.id}`,
      {
        activo: false,
      },
    );
    expect(r.status).toBe(200);
    expect((await r.json()).datos.activo).toBe(false);
    expect((await eventos('subtipo.desactivar')).some((e) => e.entidad_id === datos.id)).toBe(true);
  });
});

describe('campos adicionales (BR-18 a BR-22)', () => {
  it('CA-TIP-04: crea un campo obligatorio en su tipo y no en los demás; queda en la bitácora (BR-19)', async () => {
    const ofi = await crearTipo();
    const memo = await crearTipo();
    const r = await llamar(admin.cookie, 'POST', `/tipos-documento/${ofi.id}/campos`, campoNuevo());
    expect(r.status).toBe(201);
    const { datos } = await r.json();
    expect(datos).toMatchObject({
      clave: 'numero_externo',
      tipoDato: 'texto',
      obligatorio: true,
      orden: 1,
      activo: true,
    });
    const deOfi = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${ofi.id}/campos`)
    ).json();
    const deMemo = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${memo.id}/campos`)
    ).json();
    expect(deOfi.datos).toHaveLength(1);
    expect(deMemo.datos).toEqual([]);
    expect((await eventos('campo.crear')).some((e) => e.entidad_id === datos.id)).toBe(true);
  });

  it('CA-TIP-05: la lista guarda sus opciones y una lista sin opciones o un tipo desconocido, 422 (BR-19)', async () => {
    const t = await crearTipo();
    const ok = await llamar(admin.cookie, 'POST', `/tipos-documento/${t.id}/campos`, {
      ...campoNuevo({ clave: 'forma_pago', tipoDato: 'lista_multiple', orden: 4 }),
      opciones: [
        { valor: 'TRANSFERENCIA', etiqueta: 'Transferencia bancaria' },
        { valor: 'CHEQUE', etiqueta: 'Cheque' },
      ],
      ayuda: 'Seleccione una o más formas de pago acordadas.',
    });
    expect(ok.status).toBe(201);
    expect((await ok.json()).datos.opciones).toHaveLength(2);
    for (const extra of [
      { clave: 'sin_opciones', tipoDato: 'lista' },
      { clave: 'imagen_1', tipoDato: 'imagen' },
    ]) {
      expect(
        (await llamar(admin.cookie, 'POST', `/tipos-documento/${t.id}/campos`, campoNuevo(extra)))
          .status,
      ).toBe(422);
    }
  });

  it('CA-TIP-06: la clave repetida responde 409 y se puede usar en otro tipo', async () => {
    const [a, b] = [await crearTipo(), await crearTipo()];
    const crear = (id: string) =>
      llamar(
        admin.cookie,
        'POST',
        `/tipos-documento/${id}/campos`,
        campoNuevo({ clave: 'prioridad' }),
      );
    expect((await crear(a.id)).status).toBe(201);
    const repetida = await crear(a.id);
    expect(repetida.status).toBe(409);
    expect((await repetida.json()).error.codigo).toBe('RECURSO_DUPLICADO');
    expect((await crear(b.id)).status).toBe(201);
  });

  it('CA-TIP-07: una clave igual a un campo base responde 422 con la regla BR-20', async () => {
    const oc = await crearTipo({ categoria: 'VALOR', claseValor: 'ORDEN_COMPRA' });
    for (const clave of ['remitente', 'monto', 'tercero_id', 'fecha_vencimiento']) {
      const r = await llamar(
        admin.cookie,
        'POST',
        `/tipos-documento/${oc.id}/campos`,
        campoNuevo({ clave }),
      );
      expect(r.status).toBe(422);
      expect((await r.json()).error).toMatchObject({ codigo: 'REGLA_NEGOCIO', regla: 'BR-20' });
    }
  });

  it('CA-TIP-08: la clave no cambia pero la etiqueta sí', async () => {
    const oc = await crearTipo({ categoria: 'VALOR', claseValor: 'ORDEN_COMPRA' });
    const { datos } = await (
      await llamar(
        admin.cookie,
        'POST',
        `/tipos-documento/${oc.id}/campos`,
        campoNuevo({ clave: 'centro_costo' }),
      )
    ).json();
    const ruta = `/tipos-documento/${oc.id}/campos/${datos.id}`;
    expect((await llamar(admin.cookie, 'PATCH', ruta, { clave: 'cc' })).status).toBe(422);
    const r = await llamar(admin.cookie, 'PATCH', ruta, { etiqueta: 'Centro de costo' });
    expect(r.status).toBe(200);
    expect((await r.json()).datos).toMatchObject({
      clave: 'centro_costo',
      etiqueta: 'Centro de costo',
    });
  });

  it('CA-TIP-09: no existe ruta para eliminar un campo; se desactiva y sigue en la base (BR-21)', async () => {
    const t = await crearTipo();
    const { datos } = await (
      await llamar(
        admin.cookie,
        'POST',
        `/tipos-documento/${t.id}/campos`,
        campoNuevo({ clave: 'fecha_fin', tipoDato: 'fecha' }),
      )
    ).json();
    const ruta = `/tipos-documento/${t.id}/campos/${datos.id}`;
    expect([404, 405]).toContain((await llamar(admin.cookie, 'DELETE', ruta)).status);

    expect((await llamar(admin.cookie, 'PATCH', ruta, { activo: false })).status).toBe(200);
    const activos = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${t.id}/campos`)
    ).json();
    const todos = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${t.id}/campos?activo=todos`)
    ).json();
    expect(activos.datos).toEqual([]);
    expect(todos.datos).toHaveLength(1);
    const [fila] = await consultar(
      base.urlApp,
      `SELECT activo FROM campo_definicion WHERE id = '${datos.id}'`,
    );
    expect(fila!.activo).toBe(false);
    expect((await eventos('campo.desactivar')).some((e) => e.entidad_id === datos.id)).toBe(true);
  });

  it('CA-TIP-10: volver obligatorio un campo es una edición auditada', async () => {
    const t = await crearTipo();
    const { datos } = await (
      await llamar(
        admin.cookie,
        'POST',
        `/tipos-documento/${t.id}/campos`,
        campoNuevo({ clave: 'fecha_fin', obligatorio: false }),
      )
    ).json();
    const r = await llamar(admin.cookie, 'PATCH', `/tipos-documento/${t.id}/campos/${datos.id}`, {
      obligatorio: true,
    });
    expect(r.status).toBe(200);
    const evento = (await eventos('campo.editar')).find((e) => e.entidad_id === datos.id)!;
    expect(evento.antes).toMatchObject({ obligatorio: false });
    expect(evento.despues).toMatchObject({ obligatorio: true });
  });

  it('BR-18: reordena los campos y rechaza una lista incompleta', async () => {
    const t = await crearTipo();
    const ids: string[] = [];
    for (const [i, clave] of ['a', 'b', 'c'].entries()) {
      const { datos } = await (
        await llamar(
          admin.cookie,
          'POST',
          `/tipos-documento/${t.id}/campos`,
          campoNuevo({ clave, orden: i + 1 }),
        )
      ).json();
      ids.push(datos.id);
    }
    const reordenar = (orden: string[]) =>
      llamar(admin.cookie, 'PUT', `/tipos-documento/${t.id}/campos/orden`, { orden });
    expect((await reordenar([ids[0]!])).status).toBe(422);
    const r = await reordenar([ids[2]!, ids[0]!, ids[1]!]);
    expect(r.status).toBe(200);
    const lista = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${t.id}/campos`)
    ).json();
    expect(lista.datos.map((c: { clave: string }) => c.clave)).toEqual(['c', 'a', 'b']);
    expect((await eventos('campo.reordenar')).some((e) => e.entidad_id === t.id)).toBe(true);
  });

  it('TEC: la base impide repetir una clave en un tipo aunque se salte la API (BR-20)', async () => {
    const t = await crearTipo();
    const insertar = () =>
      consultar(
        base.urlOwner,
        `INSERT INTO campo_definicion (id, tipo_documento_id, clave, etiqueta, tipo_dato, orden) VALUES (gen_random_uuid(), '${t.id}', 'dup', 'Dup', 'texto', 1)`,
      );
    await insertar();
    await expect(insertar()).rejects.toMatchObject({ code: '23505' });
  });
});

describe('permisos sobre tipos (BR-60, BR-62, BR-63)', () => {
  it('CA-RBAC-03: sin permisos de tipos no se ve ni se cambia nada', async () => {
    const sinRoles = await entrar();
    const tipo = await crearTipo();
    expect((await llamar(sinRoles.cookie, 'GET', '/tipos-documento')).status).toBe(403);
    expect((await llamar(sinRoles.cookie, 'GET', `/tipos-documento/${tipo.id}`)).status).toBe(403);
    expect(
      (
        await llamar(sinRoles.cookie, 'POST', '/tipos-documento', {
          categoria: 'ADMINISTRATIVO',
          codigo: 'NO',
          nombre: 'No',
          confidencialPorDefecto: false,
        })
      ).status,
    ).toBe(403);
    // Un tipo que no existe tampoco revela nada a quien no tiene permiso.
    expect(
      (
        await llamar(
          sinRoles.cookie,
          'GET',
          '/tipos-documento/0193a8e2-0000-7000-8000-000000000000',
        )
      ).status,
    ).toBe(403);
    expect(
      (await llamar(admin.cookie, 'GET', '/tipos-documento/0193a8e2-0000-7000-8000-000000000000'))
        .status,
    ).toBe(404);
  });

  it('CA-RBAC-03: el permiso de un tipo no habilita a los demás ni crear tipos nuevos', async () => {
    const [a, b] = [await crearTipo(), await crearTipo()];
    const rol = await (
      await llamar(admin.cookie, 'POST', '/roles', {
        codigo: `GESTOR_${codigoNuevo()}`.slice(0, 29),
        nombre: 'Gestor de un tipo',
      })
    ).json();
    const guardar = await llamar(admin.cookie, 'PUT', `/roles/${rol.datos.id}/permisos`, {
      permisos: [
        { modulo: 'TIPOS_CAMPOS', accion: 'VER', tipoDocumentoId: a.id, alcanceOficina: 'TODAS' },
        {
          modulo: 'TIPOS_CAMPOS',
          accion: 'EDITAR',
          tipoDocumentoId: a.id,
          alcanceOficina: 'TODAS',
        },
      ],
    });
    expect(guardar.status).toBe(200);
    const gestor = await entrar();
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${gestor.id}', '${rol.datos.id}')`,
    );
    const lista = await (await llamar(gestor.cookie, 'GET', '/tipos-documento')).json();
    expect(lista.datos.map((t: { id: string }) => t.id)).toEqual([a.id]);
    expect((await llamar(gestor.cookie, 'GET', `/tipos-documento/${b.id}`)).status).toBe(403);
    expect(
      (await llamar(gestor.cookie, 'PATCH', `/tipos-documento/${a.id}`, { nombre: 'Renombrado' }))
        .status,
    ).toBe(200);
    expect(
      (await llamar(gestor.cookie, 'PATCH', `/tipos-documento/${b.id}`, { nombre: 'Ajeno' }))
        .status,
    ).toBe(403);
    // Editar no incluye crear campos ni subtipos (acción CREAR).
    expect(
      (await llamar(gestor.cookie, 'POST', `/tipos-documento/${a.id}/campos`, campoNuevo())).status,
    ).toBe(403);
  });

  it('CA-RBAC-03: un permiso de una categoría crea tipos solo de esa categoría', async () => {
    const rol = await (
      await llamar(admin.cookie, 'POST', '/roles', {
        codigo: `CAT_${codigoNuevo()}`.slice(0, 29),
        nombre: 'Solo valor',
      })
    ).json();
    await llamar(admin.cookie, 'PUT', `/roles/${rol.datos.id}/permisos`, {
      permisos: [
        { modulo: 'TIPOS_CAMPOS', accion: 'CREAR', categoria: 'VALOR', alcanceOficina: 'TODAS' },
        { modulo: 'TIPOS_CAMPOS', accion: 'VER', categoria: 'VALOR', alcanceOficina: 'TODAS' },
      ],
    });
    const usuario = await entrar();
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${usuario.id}', '${rol.datos.id}')`,
    );
    const crear = (categoria: string, extra = {}) =>
      llamar(usuario.cookie, 'POST', '/tipos-documento', {
        categoria,
        codigo: codigoNuevo(),
        nombre: 'Nuevo',
        confidencialPorDefecto: false,
        ...extra,
      });
    expect((await crear('ADMINISTRATIVO')).status).toBe(403);
    expect((await crear('VALOR', { claseValor: 'CONTRATO' })).status).toBe(201);
  });

  it('CA-RBAC-03: un permiso por un tipo que no existe se rechaza al guardar el rol', async () => {
    const rol = await (
      await llamar(admin.cookie, 'POST', '/roles', {
        codigo: `FANT_${codigoNuevo()}`.slice(0, 29),
        nombre: 'Fantasma',
      })
    ).json();
    const r = await llamar(admin.cookie, 'PUT', `/roles/${rol.datos.id}/permisos`, {
      permisos: [
        {
          modulo: 'TIPOS_CAMPOS',
          accion: 'VER',
          tipoDocumentoId: '0193a8e2-0000-7000-8000-000000000000',
          alcanceOficina: 'TODAS',
        },
      ],
    });
    expect(r.status).toBe(422);
  });
});
