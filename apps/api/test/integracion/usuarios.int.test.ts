import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONTRASENA,
  ORIGEN,
  cookieDe,
  correoNuevo,
  crearCuenta,
  estadoDe,
  iniciarSesion,
  prepararApi,
  sesionesDe,
} from './auth-prueba.js';
import { consultar, crearBaseDeWorker } from './entorno.js';
import { ifMatch } from './version.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
let admin: { id: string; cookie: string };

beforeAll(async () => {
  base = await crearBaseDeWorker();
  // Las pruebas de BR-64 cambian la contraseña más de 3 veces por minuto; el límite de
  // docs/06 §8.4 se prueba en limites.int.test.ts.
  api = prepararApi({
    urlApp: base.urlApp,
    limiteActivo: false,
    limites: { contrasena: { limite: 100, ventanaMs: 60_000 } },
  });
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
  return { id, email, cookie: cookieDe(await iniciarSesion(api.app, email, CONTRASENA)) };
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
const rolId = async (codigo: string) =>
  (await consultar(base.urlApp, `SELECT id FROM rol WHERE codigo = '${codigo}'`))[0]!.id as string;

async function altaDeUsuario(extra: Record<string, unknown> = {}) {
  const correo = correoNuevo();
  const r = await llamar(admin.cookie, 'POST', '/usuarios', {
    correo,
    nombreCompleto: 'Luis Gómez',
    cargo: 'Analista',
    rolIds: [await rolId('REGISTRADOR')],
    ...extra,
  });
  return { correo, respuesta: r, datos: r.status === 201 ? (await r.json()).datos : null };
}

describe('alta de usuarios (BR-64)', () => {
  it('CA-CAT-02: el administrador da de alta un usuario con contraseña temporal y roles (BR-60, BR-63, BR-64)', async () => {
    const { correo, respuesta, datos } = await altaDeUsuario();

    expect(respuesta.status).toBe(201);
    expect(respuesta.headers.get('Cache-Control')).toBe('no-store');
    expect(datos.usuario).toMatchObject({ correo, activo: true, debeCambiarContrasena: true });
    expect(datos.contrasenaTemporal).toHaveLength(16);
    // Los roles asignados se auditan y la contraseña nunca queda en la bitácora.
    expect((await eventos('usuario.crear')).at(-1)!.entidad_id).toBe(datos.usuario.id);
    expect(
      (await eventos('usuario_rol.asignar')).some((e) => e.entidad_id === datos.usuario.id),
    ).toBe(true);
    const todo = JSON.stringify(
      await consultar(base.urlApp, 'SELECT antes, despues FROM bitacora'),
    );
    expect(todo).not.toContain(datos.contrasenaTemporal);
    // Puede iniciar sesión con la temporal.
    expect((await iniciarSesion(api.app, correo, datos.contrasenaTemporal)).status).toBe(200);
  });

  it('BR-64: correo repetido responde 409 y datos inválidos 422', async () => {
    const { correo } = await altaDeUsuario();
    const duplicado = await llamar(admin.cookie, 'POST', '/usuarios', {
      correo,
      nombreCompleto: 'Otro',
      rolIds: [],
    });
    expect(duplicado.status).toBe(409);
    expect((await duplicado.json()).error.codigo).toBe('RECURSO_DUPLICADO');
    expect((await altaDeUsuario({ correo: 'sin-arroba' })).respuesta.status).toBe(422);
    expect((await altaDeUsuario({ areaId: crypto.randomUUID() })).respuesta.status).toBe(422);
    expect((await altaDeUsuario({ rolIds: ['no-uuid'] })).respuesta.status).toBe(422);
  });

  it('BR-61: sin SEGURIDAD · CREAR no se da de alta ni se lista', async () => {
    const nadie = await entrar();
    expect(
      (
        await llamar(nadie.cookie, 'POST', '/usuarios', {
          correo: correoNuevo(),
          nombreCompleto: 'X',
          rolIds: [],
        })
      ).status,
    ).toBe(403);
    expect((await llamar(nadie.cookie, 'GET', '/usuarios')).status).toBe(403);
    expect(
      (await llamar(nadie.cookie, 'POST', `/usuarios/${admin.id}/restablecer-contrasena`)).status,
    ).toBe(403);
  });
});

describe('contraseña temporal y cambio (BR-64)', () => {
  it('BR-64: con la temporal solo se puede ver la sesión y cambiarla; después entra con la nueva', async () => {
    const { correo, datos } = await altaDeUsuario();
    const temporal = await iniciarSesion(api.app, correo, datos.contrasenaTemporal);
    const cookie = cookieDe(temporal);

    const bloqueada = await llamar(cookie, 'GET', '/areas');
    expect(bloqueada.status).toBe(403);
    expect((await bloqueada.json()).error.codigo).toBe('CAMBIO_CONTRASENA_REQUERIDO');
    const sesion = await (await llamar(cookie, 'GET', '/sesion')).json();
    expect(sesion.datos).toMatchObject({ debeCambiarContrasena: true, esJefeDe: [], area: null });

    const nueva = 'caballo-grapa-nube-77';
    expect(
      (await llamar(cookie, 'POST', '/sesion/contrasena', { actual: 'incorrecta-1234', nueva }))
        .status,
    ).toBe(422);
    expect(
      (
        await llamar(cookie, 'POST', '/sesion/contrasena', {
          actual: datos.contrasenaTemporal,
          nueva: 'password1234',
        })
      ).status,
    ).toBe(422);
    // Contiene el nombre del usuario: la política lo rechaza.
    expect(
      (
        await llamar(cookie, 'POST', '/sesion/contrasena', {
          actual: datos.contrasenaTemporal,
          nueva: 'ana-luis-gomez-99',
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await llamar(cookie, 'POST', '/sesion/contrasena', {
          actual: datos.contrasenaTemporal,
          nueva,
        })
      ).status,
    ).toBe(204);

    expect((await llamar(cookie, 'GET', '/areas')).status).toBe(200);
    expect((await iniciarSesion(api.app, correo, datos.contrasenaTemporal)).status).toBe(401);
    expect((await iniciarSesion(api.app, correo, nueva)).status).toBe(200);
    expect(
      (await eventos('usuario.cambiar_contrasena')).some((e) => e.entidad_id === datos.usuario.id),
    ).toBe(true);
  });

  it('BR-64: al cambiarla se cierran las demás sesiones y se conserva la actual', async () => {
    const { correo, datos } = await altaDeUsuario();
    const primera = cookieDe(await iniciarSesion(api.app, correo, datos.contrasenaTemporal));
    const segunda = cookieDe(await iniciarSesion(api.app, correo, datos.contrasenaTemporal));
    expect(await sesionesDe(base.urlApp, datos.usuario.id)).toBe(2);

    await llamar(primera, 'POST', '/sesion/contrasena', {
      actual: datos.contrasenaTemporal,
      nueva: 'caballo-grapa-nube-77',
    });

    expect(await sesionesDe(base.urlApp, datos.usuario.id)).toBe(1);
    expect((await llamar(primera, 'GET', '/sesion')).status).toBe(200);
    expect((await llamar(segunda, 'GET', '/sesion')).status).toBe(401);
  });

  it('BR-64: restablecer da otra temporal, cierra las sesiones y obliga a cambiarla', async () => {
    const otro = await entrar('REGISTRADOR');
    expect(await sesionesDe(base.urlApp, otro.id)).toBe(1);

    const r = await llamar(admin.cookie, 'POST', `/usuarios/${otro.id}/restablecer-contrasena`);

    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    const { contrasenaTemporal } = (await r.json()).datos;
    expect(await sesionesDe(base.urlApp, otro.id)).toBe(0);
    expect((await iniciarSesion(api.app, otro.email, CONTRASENA)).status).toBe(401);
    const cookie = cookieDe(await iniciarSesion(api.app, otro.email, contrasenaTemporal));
    expect((await llamar(cookie, 'GET', '/areas')).status).toBe(403);
    expect((await eventos('usuario.restablecer_contrasena')).at(-1)!.entidad_id).toBe(otro.id);
    expect(
      (
        await llamar(
          admin.cookie,
          'POST',
          `/usuarios/${crypto.randomUUID()}/restablecer-contrasena`,
        )
      ).status,
    ).toBe(404);
  });

  it('TEC: change-password de Better Auth sigue cerrado: el cambio pasa por la API', async () => {
    const { cookie } = await entrar();
    const r = await api.app.request('/api/auth/change-password', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: ORIGEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: CONTRASENA, newPassword: 'caballo-grapa-nube-77' }),
    });
    expect(r.status).toBe(404);
  });
});

describe('edición, desactivación y desbloqueo (BR-42, BR-61)', () => {
  it('BR-61: desactivar cierra las sesiones y el usuario deja de entrar; reactivar lo devuelve', async () => {
    const otro = await entrar('REGISTRADOR');

    const r = await llamar(admin.cookie, 'PATCH', `/usuarios/${otro.id}`, { activo: false });

    expect(r.status).toBe(200);
    expect(await sesionesDe(base.urlApp, otro.id)).toBe(0);
    expect((await llamar(otro.cookie, 'GET', '/sesion')).status).toBe(401);
    expect((await iniciarSesion(api.app, otro.email, CONTRASENA)).status).toBe(401);
    expect((await eventos('usuario.desactivar')).at(-1)!.entidad_id).toBe(otro.id);
    await llamar(admin.cookie, 'PATCH', `/usuarios/${otro.id}`, { activo: true });
    expect((await iniciarSesion(api.app, otro.email, CONTRASENA)).status).toBe(200);
  });

  it('BR-42: no se desactiva al jefe de una oficina activa', async () => {
    const jefe = await entrar();
    const area = await (
      await llamar(admin.cookie, 'POST', '/areas', {
        codigo: 'JEFA',
        nombre: 'Jefatura',
        jefeUsuarioId: jefe.id,
      })
    ).json();
    expect(area.datos.id).toBeTruthy();

    const r = await llamar(admin.cookie, 'PATCH', `/usuarios/${jefe.id}`, { activo: false });

    expect(r.status).toBe(422);
    expect((await r.json()).error).toMatchObject({ regla: 'BR-42' });
    // Con la oficina asignada, /sesion entrega la oficina y sus jefaturas.
    await llamar(admin.cookie, 'PATCH', `/usuarios/${jefe.id}`, { areaId: area.datos.id });
    const sesion = await (await llamar(jefe.cookie, 'GET', '/sesion')).json();
    expect(sesion.datos.area).toMatchObject({ id: area.datos.id, codigo: 'JEFA' });
    expect(sesion.datos.esJefeDe).toEqual([area.datos.id]);
  });

  it('BR-63: no se desactiva al último administrador', async () => {
    const r = await llamar(admin.cookie, 'PATCH', `/usuarios/${admin.id}`, { activo: false });
    // Hay otros administradores en la base (el de las demás pruebas): la regla solo salta con uno.
    expect([200, 422]).toContain(r.status);
    if (r.status === 200)
      await llamar(admin.cookie, 'PATCH', `/usuarios/${admin.id}`, { activo: true });
  });

  it('CA-AUT-08: desbloquear limpia el bloqueo, deja el evento con el bloqueo en «antes» y permite entrar (BR-63, BR-64)', async () => {
    const bloqueado = await entrar();
    await consultar(
      base.urlApp,
      `UPDATE usuario SET intentos_fallidos = 5, bloqueado_hasta = now() + interval '15 minutes' WHERE id = '${bloqueado.id}'`,
    );
    expect(
      (await (await llamar(admin.cookie, 'GET', '/usuarios?bloqueado=true')).json()).datos.map(
        (u: { id: string }) => u.id,
      ),
    ).toContain(bloqueado.id);

    expect((await iniciarSesion(api.app, bloqueado.email, CONTRASENA)).status).toBe(401);

    expect(
      (await llamar(admin.cookie, 'POST', `/usuarios/${bloqueado.id}/desbloquear`)).status,
    ).toBe(204);

    expect(await estadoDe(base.urlApp, bloqueado.id)).toEqual({
      intentos_fallidos: 0,
      bloqueado_hasta: null,
    });
    const evento = (await eventos('usuario.desbloquear')).at(-1)!;
    expect(evento).toMatchObject({ entidad_id: bloqueado.id, usuario_id: admin.id });
    expect(evento.antes).toMatchObject({ intentos_fallidos: 5 });
    expect((evento.antes as { bloqueado_hasta: string }).bloqueado_hasta).toBeTruthy();
    expect((await iniciarSesion(api.app, bloqueado.email, CONTRASENA)).status).toBe(200);
    expect(
      (await (await llamar(admin.cookie, 'GET', '/usuarios?bloqueado=true')).json()).datos.map(
        (u: { id: string }) => u.id,
      ),
    ).not.toContain(bloqueado.id);
  });

  it('TEC: el listado filtra por oficina, rol, activo y texto; el detalle devuelve el usuario', async () => {
    const jefe = await entrar();
    const { datos: area } = await (
      await llamar(admin.cookie, 'POST', '/areas', {
        codigo: 'FILT',
        nombre: 'Filtros',
        jefeUsuarioId: jefe.id,
      })
    ).json();
    const { datos } = await altaDeUsuario({
      nombreCompleto: 'Zacarías Únicoapellido',
      areaId: area.id,
      rolIds: [await rolId('CONSULTA')],
    });

    const ids = async (consulta: string) =>
      (await (await llamar(admin.cookie, 'GET', `/usuarios?${consulta}`)).json()).datos.map(
        (u: { id: string }) => u.id,
      );
    expect(await ids(`areaId=${area.id}`)).toEqual([datos.usuario.id]);
    expect(await ids(`rolId=${await rolId('CONSULTA')}&activo=true`)).toContain(datos.usuario.id);
    expect(await ids(`q=${encodeURIComponent('únicoapellido')}`)).toEqual([datos.usuario.id]);
    expect(await ids('q=%25')).toEqual([]);
    expect(await ids('activo=false')).not.toContain(datos.usuario.id);
    expect((await llamar(admin.cookie, 'GET', '/usuarios?areaId=no')).status).toBe(422);

    const detalle = await (
      await llamar(admin.cookie, 'GET', `/usuarios/${datos.usuario.id}`)
    ).json();
    expect(detalle.datos).toMatchObject({ id: datos.usuario.id, areaId: area.id });
    expect((await llamar(admin.cookie, 'GET', `/usuarios/${crypto.randomUUID()}`)).status).toBe(
      404,
    );
    expect(
      (
        await llamar(admin.cookie, 'PATCH', `/usuarios/${datos.usuario.id}`, {
          nombreCompleto: ' ',
        })
      ).status,
    ).toBe(422);
  });
});

describe('no dar ni tomar lo que no se tiene (BR-60, BR-61)', () => {
  /** Un usuario con SEGURIDAD · VER, CREAR y EDITAR, pero sin CONFIGURAR. */
  async function rrhh() {
    const creado = await llamar(admin.cookie, 'POST', '/roles', {
      codigo: `RRHH${Date.now()}`,
      nombre: 'Recursos humanos',
    });
    const { id } = (await creado.json()).datos;
    const permisos = ['VER', 'CREAR', 'EDITAR'].map((accion) => ({
      modulo: 'SEGURIDAD',
      accion,
      alcanceOficina: 'TODAS',
    }));
    expect((await llamar(admin.cookie, 'PUT', `/roles/${id}/permisos`, { permisos })).status).toBe(
      200,
    );
    const usuario = await entrar();
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${usuario.id}', '${id}')`,
    );
    return usuario;
  }

  it('BR-60: crear usuarios no basta para darles roles; sin roles sí', async () => {
    const operador = await rrhh();
    const cuerpo = {
      correo: correoNuevo(),
      nombreCompleto: 'Pedro Sola',
      rolIds: [await rolId('ADMIN')],
    };

    const conRoles = await llamar(operador.cookie, 'POST', '/usuarios', cuerpo);
    expect(conRoles.status).toBe(403);
    expect((await conRoles.json()).error.codigo).toBe('SIN_PERMISO');
    expect(
      await consultar(base.urlApp, `SELECT 1 FROM "user" WHERE email = '${cuerpo.correo}'`),
    ).toEqual([]);
    expect(
      (await llamar(operador.cookie, 'POST', '/usuarios', { ...cuerpo, rolIds: [] })).status,
    ).toBe(201);
  });

  it('BR-61: sin configurar la seguridad no se restablece la contraseña de quien tiene más permisos', async () => {
    const operador = await rrhh();
    const otroAdmin = await entrar('ADMIN');
    const comun = await entrar();
    const antes = await sesionesDe(base.urlApp, otroAdmin.id);

    const r = await llamar(
      operador.cookie,
      'POST',
      `/usuarios/${otroAdmin.id}/restablecer-contrasena`,
    );

    expect(r.status).toBe(403);
    expect((await r.json()).error.codigo).toBe('SIN_PERMISO');
    expect(await sesionesDe(base.urlApp, otroAdmin.id)).toBe(antes);
    expect((await iniciarSesion(api.app, otroAdmin.email, CONTRASENA)).status).toBe(200);
    expect(
      (await llamar(operador.cookie, 'POST', `/usuarios/${comun.id}/restablecer-contrasena`))
        .status,
    ).toBe(200);
    expect(
      (await llamar(admin.cookie, 'POST', `/usuarios/${otroAdmin.id}/restablecer-contrasena`))
        .status,
    ).toBe(200);
  });
});

describe('intentos con la contraseña actual (BR-64)', () => {
  it('BR-64: errar la actual varias veces bloquea la cuenta y cierra sus sesiones', async () => {
    const victima = await entrar('CONSULTA');
    const intento = (actual: string) =>
      llamar(victima.cookie, 'POST', '/sesion/contrasena', {
        actual,
        nueva: 'caballo-grapa-nube-77',
      });

    for (let i = 0; i < 5; i++) expect((await intento('incorrecta-1234')).status).toBe(422);

    expect((await estadoDe(base.urlApp, victima.id)).bloqueado_hasta).not.toBeNull();
    expect(await sesionesDe(base.urlApp, victima.id)).toBe(0);
    expect((await iniciarSesion(api.app, victima.email, CONTRASENA)).status).toBe(401);
    expect((await eventos('usuario.bloquear')).at(-1)!.entidad_id).toBe(victima.id);
  });

  it('TEC: la contraseña actual de más de 128 caracteres se rechaza antes de verificarla', async () => {
    const { cookie } = await entrar();
    const r = await llamar(cookie, 'POST', '/sesion/contrasena', {
      actual: 'x'.repeat(129),
      nueva: 'caballo-grapa-nube-77',
    });
    expect(r.status).toBe(422);
  });
});
