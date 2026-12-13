import { respuestaErrorSchema, respuestaSesionSchema } from '@sgd/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CONTRASENA,
  ORIGEN,
  cookieDe,
  correoNuevo,
  crearCuenta,
  iniciarSesion,
  prepararApi,
} from './auth-prueba.js';
import { consultar, crearBaseDeWorker, urlPuertoCerrado } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
});

afterAll(async () => {
  await api?.cerrar();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function entrar() {
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  const cookie = cookieDe(await iniciarSesion(api.app, email, CONTRASENA));
  return { id, cookie };
}

const pedir = (ruta: string, cookie?: string) =>
  api.app.request(ruta, cookie ? { headers: { Cookie: cookie } } : {});

async function esperar401(respuesta: Response) {
  expect(respuesta.status).toBe(401);
  const cuerpo = (await respuesta.json()) as object;
  expect(Object.keys(cuerpo)).toEqual(['error']);
  const { error } = respuestaErrorSchema.parse(cuerpo);
  expect(error.codigo).toBe('NO_AUTENTICADO');
  expect(error.traceId).toBe(respuesta.headers.get('X-Request-Id'));
}

describe('sesión obligatoria en /api/v1', () => {
  it.each(['/api/v1/documentos', '/api/v1/sesion', '/api/v1', '/api/v1/salud/otra'])(
    'CA-AUT-03: sin sesión, GET %s responde 401 y sin datos',
    async (ruta) => {
      await esperar401(await pedir(ruta));
    },
  );

  it('CA-AUT-03: una cookie que no es de ninguna sesión responde 401', async () => {
    await esperar401(await pedir('/api/v1/sesion', 'better-auth.session_token=inventada.firma'));
  });

  it('CA-AUT-03: sin sesión, un POST a /api/v1/salud no es público', async () => {
    await esperar401(
      await api.app.request('/api/v1/salud', { method: 'POST', headers: { Origin: ORIGEN } }),
    );
  });

  it('TEC: la salud sigue siendo pública', async () => {
    expect((await pedir('/api/v1/salud')).status).toBe(200);
  });

  it('TEC: con sesión, una ruta inexistente responde 404', async () => {
    const { cookie } = await entrar();

    const respuesta = await pedir('/api/v1/documentos', cookie);

    expect(respuesta.status).toBe(404);
    expect(respuestaErrorSchema.parse(await respuesta.json()).error.codigo).toBe('NO_ENCONTRADO');
  });

  it('CA-AUT-04: tras cerrar sesión, la cookie anterior recibe 401 en /api/v1', async () => {
    const { cookie } = await entrar();
    expect((await pedir('/api/v1/sesion', cookie)).status).toBe(200);

    await api.app.request('/api/auth/sign-out', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: ORIGEN },
    });

    await esperar401(await pedir('/api/v1/sesion', cookie));
  });

  it('TEC: una sesión vencida recibe 401', async () => {
    const { id, cookie } = await entrar();
    await consultar(
      base.urlApp,
      `UPDATE session SET expires_at = now() - interval '1 second' WHERE user_id = '${id}'`,
    );

    await esperar401(await pedir('/api/v1/sesion', cookie));
  });

  it('BR-61: al desactivar al usuario, su cookie vigente recibe 401', async () => {
    const { id, cookie } = await entrar();
    expect((await pedir('/api/v1/sesion', cookie)).status).toBe(200);

    await consultar(base.urlApp, `UPDATE usuario SET activo = false WHERE id = '${id}'`);

    await esperar401(await pedir('/api/v1/sesion', cookie));
    await esperar401(await pedir('/api/v1/documentos', cookie));
  });

  it('BR-61: sin fila en usuario, una sesión vigente recibe 401', async () => {
    const { id, cookie } = await entrar();

    await consultar(base.urlOwner, `DELETE FROM usuario WHERE id = '${id}'`);

    await esperar401(await pedir('/api/v1/sesion', cookie));
  });

  it('TEC: al renovar la sesión, la respuesta renueva también la cookie', async () => {
    const { id, cookie } = await entrar();
    // Quedan 6 horas de 8: pasó más de `updateAge` (1 hora).
    await consultar(
      base.urlApp,
      `UPDATE session SET expires_at = now() + interval '6 hours' WHERE user_id = '${id}'`,
    );

    const respuesta = await pedir('/api/v1/sesion', cookie);

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.getSetCookie()[0]).toMatch(/session_token=.*Max-Age=28800/);
  });

  it('TEC: con la base caída responde ERROR_INTERNO sin el token en el log', async () => {
    const { cookie } = await entrar();
    const token = cookie.split('=')[1]!.split('.')[0]!;
    const caida = prepararApi({ urlApp: await urlPuertoCerrado() });
    const salida = [
      vi.spyOn(console, 'error').mockImplementation(() => {}),
      vi.spyOn(console, 'warn').mockImplementation(() => {}),
      vi.spyOn(console, 'log').mockImplementation(() => {}),
    ];
    try {
      const respuesta = await caida.app.request('/api/v1/sesion', { headers: { Cookie: cookie } });

      expect(respuesta.status).toBe(500);
      const { error } = respuestaErrorSchema.parse(await respuesta.json());
      expect(error.codigo).toBe('ERROR_INTERNO');
      const registrado = JSON.stringify(
        salida.flatMap((espia) => espia.mock.calls),
        (_, valor: unknown) =>
          valor instanceof Error
            ? { message: valor.message, stack: valor.stack, cause: valor.cause }
            : valor,
      );
      expect(registrado).toContain(error.traceId);
      expect(registrado).not.toContain(token);
    } finally {
      await caida.cerrar();
    }
  });
});

describe('GET /api/v1/sesion', () => {
  it('BR-61: entrega el perfil sin oficina, jefaturas, roles ni permisos', async () => {
    const { id, cookie } = await entrar();
    await consultar(base.urlApp, `UPDATE usuario SET cargo = 'Analista' WHERE id = '${id}'`);

    const respuesta = await pedir('/api/v1/sesion', cookie);

    expect(respuesta.status).toBe(200);
    const cuerpo = (await respuesta.json()) as unknown;
    expect(cuerpo).toEqual({
      datos: {
        id,
        nombreCompleto: 'Ana Pérez',
        cargo: 'Analista',
        area: null,
        esJefeDe: [],
        debeCambiarContrasena: false,
        roles: [],
        configuracion: {
          zonaHoraria: 'America/Panama',
          plazoOficinaDias: 30,
          semaforoPorcentajeAviso: 75,
          pdfMaxMb: 20,
        },
        permisos: [],
      },
    });
    expect(respuestaSesionSchema.parse(cuerpo)).toEqual(cuerpo);
  });
});
