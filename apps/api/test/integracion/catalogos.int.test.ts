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

describe('oficinas (BR-42, BR-70)', () => {
  it('CA-CAT-01: el administrador crea una oficina con jefe (BR-42) y queda en la bitácora (BR-70)', async () => {
    const jefe = await entrar();
    const r = await llamar(admin.cookie, 'POST', '/areas', {
      codigo: 'LEG',
      nombre: 'Legal',
      jefeUsuarioId: jefe.id,
    });
    expect(r.status).toBe(201);
    const { datos } = await r.json();
    expect(datos).toMatchObject({ codigo: 'LEG', activo: true, jefeUsuarioId: jefe.id });
    const evento = (await eventos('area.crear')).at(-1)!;
    expect(evento).toMatchObject({ usuario_id: admin.id, entidad_id: datos.id });
  });

  it('CA-CAT-06: sin jefe responde 422 con regla BR-42 y no crea la oficina', async () => {
    const r = await llamar(admin.cookie, 'POST', '/areas', {
      codigo: 'SINJEFE',
      nombre: 'Sin jefe',
    });
    expect(r.status).toBe(422);
    expect((await r.json()).error).toMatchObject({ codigo: 'REGLA_NEGOCIO', regla: 'BR-42' });
    expect(await consultar(base.urlApp, `SELECT 1 FROM area WHERE codigo = 'SINJEFE'`)).toEqual([]);
  });

  it('CA-CAT-06: la base impide una oficina activa sin jefe aunque se salte la API (BR-42)', async () => {
    await expect(
      consultar(
        base.urlOwner,
        `INSERT INTO area (id, codigo, nombre, activo) VALUES (gen_random_uuid(), 'RAW', 'Cruda', true)`,
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('CA-CAT-06: no se puede quitar el jefe a una oficina activa; cambiarlo sí queda auditado (BR-42)', async () => {
    const [j1, j2] = [await entrar(), await entrar()];
    const { datos } = await (
      await llamar(admin.cookie, 'POST', '/areas', {
        codigo: 'FIN',
        nombre: 'Finanzas',
        jefeUsuarioId: j1.id,
      })
    ).json();
    expect(
      (await llamar(admin.cookie, 'PATCH', `/areas/${datos.id}`, { jefeUsuarioId: null })).status,
    ).toBe(422);
    expect(
      (await llamar(admin.cookie, 'PATCH', `/areas/${datos.id}`, { jefeUsuarioId: j2.id })).status,
    ).toBe(200);
    const evento = (await eventos('area.editar')).at(-1)!;
    expect(evento.antes).toMatchObject({ jefeUsuarioId: j1.id });
    expect(evento.despues).toMatchObject({ jefeUsuarioId: j2.id });
    expect(
      (await llamar(admin.cookie, 'PATCH', `/areas/${datos.id}`, { activo: false })).status,
    ).toBe(200);
    expect((await eventos('area.desactivar')).length).toBeGreaterThan(0);
  });

  it('TEC: cualquier usuario con sesión lista las oficinas; crear y ver el detalle exigen permiso', async () => {
    const sinRoles = await entrar();
    expect((await llamar(sinRoles.cookie, 'GET', '/areas')).status).toBe(200);
    expect(
      (
        await llamar(sinRoles.cookie, 'POST', '/areas', {
          codigo: 'X1',
          nombre: 'X',
          jefeUsuarioId: sinRoles.id,
        })
      ).status,
    ).toBe(403);
    const [area] = await consultar(base.urlApp, 'SELECT id FROM area LIMIT 1');
    expect((await llamar(sinRoles.cookie, 'GET', `/areas/${area!.id}`)).status).toBe(403);
    const detalle = await (await llamar(admin.cookie, 'GET', `/areas/${area!.id}`)).json();
    expect(detalle.datos.area.id).toBe(area!.id);
    expect((await llamar(admin.cookie, 'GET', '/areas/no-es-uuid')).status).toBe(404);
  });
});

describe('terceros (BR-17, BR-70)', () => {
  const tercero = (extra = {}) => ({
    tipoIdentificacion: 'RUC',
    identificacion: `R-${crypto.randomUUID().slice(0, 8)}`,
    razonSocial: 'Proveedora Uno',
    ...extra,
  });

  it('CA-CAT-03: crea un tercero (BR-17), queda activo y se busca por razón social e identificación', async () => {
    const datos = tercero({ razonSocial: 'Ferretería Gómez_100%' });
    const r = await llamar(admin.cookie, 'POST', '/terceros', datos);
    expect(r.status).toBe(201);
    const creado = (await r.json()).datos;
    expect(creado.activo).toBe(true);
    expect((await eventos('tercero.crear')).at(-1)!.entidad_id).toBe(creado.id);

    const porNombre = await (
      await llamar(admin.cookie, 'GET', `/terceros?q=${encodeURIComponent('gómez_100%')}`)
    ).json();
    expect(porNombre.datos.map((t: { id: string }) => t.id)).toEqual([creado.id]);
    // `%` y `_` se buscan como texto, no como comodines.
    expect(
      (await (await llamar(admin.cookie, 'GET', '/terceros?q=%25')).json()).datos,
    ).toHaveLength(1);
    const porId = await (
      await llamar(
        admin.cookie,
        'GET',
        `/terceros?identificacion=${datos.identificacion.toLowerCase()}`,
      )
    ).json();
    expect(porId.datos).toHaveLength(1);
    expect((await llamar(admin.cookie, 'GET', `/terceros/${creado.id}`)).status).toBe(200);
  });

  it('CA-CAT-04: no se admiten dos terceros con la misma identificación (409, sin crear el segundo)', async () => {
    const datos = tercero();
    expect((await llamar(admin.cookie, 'POST', '/terceros', datos)).status).toBe(201);

    const duplicado = await llamar(admin.cookie, 'POST', '/terceros', {
      ...tercero({ razonSocial: 'Otra razón social' }),
      identificacion: datos.identificacion,
    });

    expect(duplicado.status).toBe(409);
    expect((await duplicado.json()).error.codigo).toBe('RECURSO_DUPLICADO');
    const filas = await consultar(
      base.urlApp,
      `SELECT 1 FROM tercero WHERE identificacion = '${datos.identificacion.toUpperCase()}'`,
    );
    expect(filas).toHaveLength(1);
  });

  it('BR-17: el registrador crea y busca terceros de valor, pero no los edita', async () => {
    const registrador = await entrar('REGISTRADOR');
    const r = await llamar(registrador.cookie, 'POST', '/terceros', tercero());
    expect(r.status).toBe(201);
    const { datos } = await r.json();
    expect((await llamar(registrador.cookie, 'GET', '/terceros')).status).toBe(200);
    expect((await llamar(registrador.cookie, 'GET', `/terceros/${datos.id}`)).status).toBe(200);
    expect(
      (await llamar(registrador.cookie, 'PATCH', `/terceros/${datos.id}`, { activo: false }))
        .status,
    ).toBe(403);
  });

  it('BR-61: sin permisos no se ve ni se crea', async () => {
    const nadie = await entrar();
    expect((await llamar(nadie.cookie, 'GET', '/terceros')).status).toBe(403);
    expect((await llamar(nadie.cookie, 'POST', '/terceros', tercero())).status).toBe(403);
    const consulta = await entrar('CONSULTA');
    expect((await llamar(consulta.cookie, 'POST', '/terceros', tercero())).status).toBe(403);
  });

  it('BR-50: editar y desactivar quedan auditados y validan los datos', async () => {
    const { datos } = await (await llamar(admin.cookie, 'POST', '/terceros', tercero())).json();
    expect(
      (await llamar(admin.cookie, 'PATCH', `/terceros/${datos.id}`, { correo: 'mal' })).status,
    ).toBe(422);
    expect(
      (
        await llamar(admin.cookie, 'PATCH', `/terceros/${datos.id}`, {
          razonSocial: 'Nueva razón',
          activo: false,
        })
      ).status,
    ).toBe(200);
    expect((await eventos('tercero.editar')).length).toBeGreaterThan(0);
    expect((await eventos('tercero.desactivar')).length).toBeGreaterThan(0);
    expect(
      (await llamar(admin.cookie, 'PATCH', `/terceros/${crypto.randomUUID()}`, { activo: false }))
        .status,
    ).toBe(404);
    const inactivos = await (await llamar(admin.cookie, 'GET', '/terceros?activo=false')).json();
    expect(inactivos.datos.some((t: { id: string }) => t.id === datos.id)).toBe(true);
    expect((await llamar(admin.cookie, 'GET', '/terceros?activo=quizas')).status).toBe(422);
  });
});
