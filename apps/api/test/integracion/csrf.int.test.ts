import { respuestaErrorSchema } from '@sgd/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONTRASENA,
  ORIGEN,
  cookieDe,
  correoNuevo,
  crearCuenta,
  estadoDe,
  huella,
  iniciarSesion,
  prepararApi,
  sesionesDe,
} from './auth-prueba.js';
import { crearBaseDeWorker } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
});

afterAll(async () => {
  await api?.cerrar();
});

const AJENO = 'https://atacante.example';

const ORIGENES_MALOS: [string, Record<string, string>][] = [
  ['Origin ajeno', { Origin: AJENO }],
  ['sin Origin ni Referer', {}],
  ['Origin null', { Origin: 'null' }],
  ['Origin null con Referer confiable', { Origin: 'null', Referer: `${ORIGEN}/` }],
  ['Origin ajeno con Referer confiable', { Origin: AJENO, Referer: `${ORIGEN}/` }],
  ['Referer ajeno', { Referer: `${AJENO}/pagina` }],
  ['Referer que no es una URL', { Referer: 'no-es-una-url' }],
  ['Origin que solo empieza como el confiable', { Origin: `${ORIGEN}.atacante.example` }],
];

const TIPOS: [string, string][] = [
  ['application/json', '{}'],
  ['application/x-www-form-urlencoded', 'a=1'],
];

async function esperar403(respuesta: Response) {
  expect(respuesta.status).toBe(403);
  const { error } = respuestaErrorSchema.parse(await respuesta.json());
  expect(error.codigo).toBe('CSRF_INVALIDO');
  expect(error.traceId).toBe(respuesta.headers.get('X-Request-Id'));
  expect(respuesta.headers.getSetCookie()).toEqual([]);
}

async function entrar() {
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  const cookie = cookieDe(await iniciarSesion(api.app, email, CONTRASENA));
  return { id, cookie };
}

describe('CSRF (docs/05 §1.3)', () => {
  describe.each(['/api/v1/documentos', '/api/auth/sign-in/email', '/api/auth/sign-out'])(
    'POST %s',
    (ruta) => {
      describe.each(TIPOS)('%s', (tipo, cuerpo) => {
        it.each(ORIGENES_MALOS)('TEC: %s responde 403 CSRF_INVALIDO', async (_, cabeceras) => {
          await esperar403(
            await api.app.request(ruta, {
              method: 'POST',
              headers: { 'Content-Type': tipo, ...cabeceras },
              body: cuerpo,
            }),
          );
        });
      });
    },
  );

  it.each(['PUT', 'PATCH', 'DELETE'])('TEC: %s también se comprueba', async (method) => {
    await esperar403(
      await api.app.request('/api/v1/documentos', { method, headers: { Origin: AJENO } }),
    );
  });

  it.each(['GET', 'HEAD', 'OPTIONS'])('TEC: %s no se comprueba', async (method) => {
    const respuesta = await api.app.request('/api/v1/documentos', {
      method,
      headers: { Origin: AJENO },
    });

    expect(respuesta.status).toBe(401);
  });

  it.each<[string, Record<string, string>]>([
    ['Origin de confianza', { Origin: ORIGEN }],
    ['solo Referer de confianza', { Referer: `${ORIGEN}/una/pagina?x=1` }],
  ])('TEC: con %s la petición pasa', async (_, cabeceras) => {
    const { cookie } = await entrar();

    const respuesta = await api.app.request('/api/v1/documentos', {
      method: 'POST',
      headers: { Cookie: cookie, ...cabeceras },
    });

    expect(respuesta.status).toBe(404);
  });

  it('TEC: con sesión válida, un Origin ajeno responde 403 y no cierra la sesión', async () => {
    const { id, cookie } = await entrar();

    for (const ruta of ['/api/v1/documentos', '/api/auth/sign-out']) {
      await esperar403(
        await api.app.request(ruta, {
          method: 'POST',
          headers: { Cookie: cookie, Origin: AJENO },
        }),
      );
    }
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
  });

  it('BR-64: un inicio de sesión desde otro origen no cuenta intentos ni delata si la cuenta está bloqueada', async () => {
    const libre = correoNuevo();
    const libreId = await crearCuenta(api.auth, base.urlApp, { email: libre });
    const bloqueada = correoNuevo();
    const bloqueadaId = await crearCuenta(api.auth, base.urlApp, { email: bloqueada });
    for (let i = 0; i < 5; i++) await iniciarSesion(api.app, bloqueada, 'contraseña-incorrecta');
    const antes = await estadoDe(base.urlApp, bloqueadaId);

    for (const origen of [AJENO, 'null', undefined]) {
      const intentar = (email: string) =>
        api.app.request('/api/auth/sign-in/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(origen ? { Origin: origen } : {}) },
          body: JSON.stringify({ email, password: CONTRASENA }),
        });

      const deLibre = await huella(await intentar(libre));
      expect(deLibre.estado).toBe(403);
      expect(await huella(await intentar(bloqueada))).toEqual(deLibre);
    }

    expect(await estadoDe(base.urlApp, libreId)).toEqual({
      intentos_fallidos: 0,
      bloqueado_hasta: null,
    });
    expect(await estadoDe(base.urlApp, bloqueadaId)).toEqual(antes);
    expect(await sesionesDe(base.urlApp, libreId)).toBe(0);
  });
});
