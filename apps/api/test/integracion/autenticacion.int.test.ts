import { respuestaErrorSchema } from '@sgd/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONTRASENA,
  MENSAJE_FALLO,
  ORIGEN,
  cookieDe,
  correoNuevo,
  crearCuenta,
  huella,
  iniciarSesion,
  prepararApi,
  sesionesDe,
} from './auth-prueba.js';
import { consultar, crearBaseDeWorker } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
});

afterAll(async () => {
  await api?.cerrar();
});

const cuenta = (opciones: { email?: string; perfil?: boolean; activo?: boolean } = {}) =>
  crearCuenta(api.auth, base.urlApp, { email: correoNuevo(), ...opciones });

async function contar(tabla: string) {
  const filas = await consultar(base.urlApp, `SELECT count(*)::int AS n FROM "${tabla}"`);
  return filas[0]!.n as number;
}

function obtenerSesion(cookie: string) {
  return api.app.request('/api/auth/get-session', { headers: { Cookie: cookie } });
}

function cerrarSesion(cookie: string, origen = ORIGEN) {
  return api.app.request('/api/auth/sign-out', {
    method: 'POST',
    headers: { Cookie: cookie, Origin: origen },
  });
}

describe('POST /api/auth/sign-in/email', () => {
  it('BR-61: un usuario activo con la contraseña correcta obtiene la cookie de sesión', async () => {
    const email = correoNuevo();
    const id = await cuenta({ email });

    const respuesta = await iniciarSesion(api.app, email, CONTRASENA);

    expect(respuesta.status).toBe(200);
    const [cookie, ...otras] = respuesta.headers.getSetCookie();
    expect(otras).toEqual([]);
    expect(cookie).toMatch(/^better-auth\.session_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Max-Age=28800/);
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
  });

  it('TEC: la respuesta del inicio de sesión no expone el token a JavaScript', async () => {
    const email = correoNuevo();
    await cuenta({ email });

    const respuesta = await iniciarSesion(api.app, email, CONTRASENA);
    const texto = await respuesta.text();
    const token = cookieDe(respuesta).split('=')[1]!.split('.')[0]!;

    expect(JSON.parse(texto)).not.toHaveProperty('token');
    expect(texto).not.toContain(token);
  });

  it('CA-AUT-02: una contraseña incorrecta da el error genérico y no crea sesión', async () => {
    const email = correoNuevo();
    const id = await cuenta({ email });

    const respuesta = await iniciarSesion(api.app, email, 'contraseña-incorrecta-123');

    expect(respuesta.status).toBe(401);
    expect(respuesta.headers.getSetCookie()).toEqual([]);
    const cuerpo = respuestaErrorSchema.parse(await respuesta.json());
    expect(cuerpo.error.codigo).toBe('NO_AUTENTICADO');
    expect(cuerpo.error.mensaje).toBe(MENSAJE_FALLO);
    expect(cuerpo.error.traceId).toBe(respuesta.headers.get('X-Request-Id'));
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
  });

  it.each([
    ['sin perfil', { perfil: false }],
    ['inactivo', { activo: false }],
  ])(
    'BR-61: un usuario %s no obtiene sesión y la respuesta es la de una contraseña incorrecta',
    async (_, opciones) => {
      const email = correoNuevo();
      const id = await cuenta({ email, ...opciones });
      const otro = correoNuevo();
      await cuenta({ email: otro });

      const rechazo = await huella(await iniciarSesion(api.app, email, CONTRASENA));
      const incorrecta = await huella(await iniciarSesion(api.app, otro, 'contraseña-incorrecta'));

      expect(rechazo).toEqual(incorrecta);
      expect(await sesionesDe(base.urlApp, id)).toBe(0);
    },
  );

  it('BR-61: un correo inexistente recibe la misma respuesta que una contraseña incorrecta', async () => {
    const email = correoNuevo();
    await cuenta({ email });

    const inexistente = await huella(await iniciarSesion(api.app, correoNuevo(), CONTRASENA));
    const incorrecta = await huella(await iniciarSesion(api.app, email, 'contraseña-incorrecta'));

    expect(inexistente).toEqual(incorrecta);
  });

  it.each([
    ['contraseña vacía', 'existente', ''],
    ['contraseña de 129 caracteres', 'existente', 'x'.repeat(129)],
    ['correo mal formado', 'no-es-un-correo', CONTRASENA],
    ['correo que no es texto', 42, CONTRASENA],
    ['contraseña que no es texto', 'existente', { $ne: null }],
    ['sin correo', undefined, CONTRASENA],
  ])('BR-64: %s da el fallo genérico, sin 500 ni sesión', async (_, correo, password) => {
    const email = correoNuevo();
    const id = await cuenta({ email });

    const respuesta = await iniciarSesion(
      api.app,
      correo === 'existente' ? email : correo,
      password,
    );
    const { estado, cuerpo } = await huella(respuesta);

    expect(estado).toBe(401);
    expect(cuerpo).toEqual({ error: { codigo: 'NO_AUTENTICADO', mensaje: MENSAJE_FALLO } });
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
  });

  it('BR-64: un cuerpo que no es JSON da el fallo genérico, sin 500', async () => {
    const respuesta = await api.app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGEN },
      body: '{no es json',
    });

    expect(respuesta.status).toBe(401);
    expect((await huella(respuesta)).cuerpo.error).toEqual({
      codigo: 'NO_AUTENTICADO',
      mensaje: MENSAJE_FALLO,
    });
  });

  it('BR-64: el correo con mayúsculas y espacios identifica a la misma cuenta', async () => {
    const email = correoNuevo();
    const id = await cuenta({ email });

    const respuesta = await iniciarSesion(api.app, `  ${email.toUpperCase()} `, CONTRASENA);

    expect(respuesta.status).toBe(200);
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
  });
});

describe('POST /api/auth/sign-out', () => {
  it('CA-AUT-04: tras cerrar sesión, la cookie anterior ya no vale', async () => {
    const email = correoNuevo();
    const id = await cuenta({ email });
    const cookie = cookieDe(await iniciarSesion(api.app, email, CONTRASENA));
    const antes = await obtenerSesion(cookie);
    expect(((await antes.json()) as { user: { email: string } }).user.email).toBe(email);

    const cierre = await cerrarSesion(cookie);

    expect(cierre.status).toBe(200);
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
    const despues = await obtenerSesion(cookie);
    expect(await despues.json()).toBeNull();
  });

  it('TEC: Better Auth rechaza el cierre de sesión con cookie desde un origen ajeno', async () => {
    const email = correoNuevo();
    const id = await cuenta({ email });
    const cookie = cookieDe(await iniciarSesion(api.app, email, CONTRASENA));

    const respuesta = await cerrarSesion(cookie, 'https://atacante.example');

    expect(respuesta.status).toBe(403);
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
  });
});

describe('GET /api/auth/get-session', () => {
  it('TEC: no expone el token de la sesión a JavaScript', async () => {
    const email = correoNuevo();
    await cuenta({ email });
    const inicio = await iniciarSesion(api.app, email, CONTRASENA);
    const cookie = cookieDe(inicio);
    const token = cookie.split('=')[1]!.split('.')[0]!;

    const respuesta = await obtenerSesion(cookie);
    const texto = await respuesta.text();

    expect(respuesta.status).toBe(200);
    expect(JSON.parse(texto).user.email).toBe(email);
    expect(texto).not.toContain(token);
  });
});

describe('POST /api/auth/sign-up/email', () => {
  it('CA-AUT-06: el alta pública responde 404 y no crea filas en user ni en usuario', async () => {
    const usuariosAntes = await contar('user');
    const perfilesAntes = await contar('usuario');

    const respuesta = await api.app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGEN },
      body: JSON.stringify({ email: correoNuevo(), password: CONTRASENA, name: 'Intrusa' }),
    });

    expect(respuesta.status).toBe(404);
    expect(respuestaErrorSchema.parse(await respuesta.json()).error.codigo).toBe('NO_ENCONTRADO');
    expect(await contar('user')).toBe(usuariosAntes);
    expect(await contar('usuario')).toBe(perfilesAntes);
  });
});
