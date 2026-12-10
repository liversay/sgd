import type { AddressInfo } from 'node:net';
import { serve, type ServerType } from '@hono/node-server';
import { respuestaErrorSchema } from '@sgd/shared';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CONTRASENA, ORIGEN, correoNuevo, crearCuenta, prepararApi } from './auth-prueba.js';
import { consultar, crearBaseDeWorker } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi> | undefined;
let servidor: ServerType | undefined;
let url: string;

beforeAll(async () => {
  base = await crearBaseDeWorker();
});

beforeEach(async () => {
  await consultar(base.urlApp, 'DELETE FROM rate_limit');
});

afterEach(async () => {
  await new Promise<void>((listo) => (servidor ? servidor.close(() => listo()) : listo()));
  await api?.cerrar();
  servidor = undefined;
  api = undefined;
});

/** Servidor HTTP real: la IP del cliente sale del socket, como en producción. */
async function levantar({ confiarEnProxy = false } = {}) {
  api = prepararApi({ urlApp: base.urlApp, limiteActivo: true, confiarEnProxy });
  const app = api.app;
  await new Promise<void>((listo) => {
    servidor = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => listo());
  });
  url = `http://127.0.0.1:${(servidor!.address() as AddressInfo).port}`;
}

function intentar(cabeceras: Record<string, string> = {}, email = 'nadie@sgd.test') {
  return fetch(`${url}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGEN, ...cabeceras },
    body: JSON.stringify({ email, password: 'contraseña-incorrecta' }),
  });
}

describe('límite de inicios de sesión por IP (docs/06 §8.4)', () => {
  it('TEC: límite: el 6.º intento en un minuto responde 429 DEMASIADAS_SOLICITUDES con Retry-After', async () => {
    await levantar();
    for (let i = 0; i < 5; i++) expect((await intentar()).status).toBe(401);

    const respuesta = await intentar();

    expect(respuesta.status).toBe(429);
    const segundos = Number(respuesta.headers.get('Retry-After'));
    expect(segundos).toBeGreaterThan(0);
    expect(segundos).toBeLessThanOrEqual(60);
    expect(respuesta.headers.get('X-Retry-After')).toBeNull();
    const cuerpo = respuestaErrorSchema.parse(await respuesta.json());
    expect(cuerpo.error.codigo).toBe('DEMASIADAS_SOLICITUDES');
    expect(cuerpo.error.traceId).toBe(respuesta.headers.get('X-Request-Id'));
  });

  it('TEC: límite: el 6.º intento se rechaza aunque la contraseña sea correcta', async () => {
    await levantar();
    const email = correoNuevo();
    await crearCuenta(api!.auth, base.urlApp, { email });
    for (let i = 0; i < 5; i++) await intentar();

    const respuesta = await fetch(`${url}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGEN },
      body: JSON.stringify({ email, password: CONTRASENA }),
    });

    expect(respuesta.status).toBe(429);
    expect(respuesta.headers.getSetCookie()).toEqual([]);
  });

  it('TEC: límite: una X-Forwarded-For o una cabecera interna falsas no cambian el contador', async () => {
    await levantar();
    for (let i = 0; i < 5; i++) {
      const falsa = `203.0.113.${i + 1}`;
      await intentar({ 'X-Forwarded-For': falsa, 'X-Sgd-Ip-Cliente': falsa });
    }

    const respuesta = await intentar({
      'X-Forwarded-For': '198.51.100.9',
      'X-Sgd-Ip-Cliente': '198.51.100.9',
    });

    expect(respuesta.status).toBe(429);
    const filas = await consultar(base.urlApp, 'SELECT key FROM rate_limit');
    expect(filas.map((f) => f.key)).toEqual(['127.0.0.1|/sign-in/email']);
  });

  it('TEC: límite: con TRUST_PROXY cuenta por la IP que agrega el proxy en X-Forwarded-For', async () => {
    await levantar({ confiarEnProxy: true });
    for (let i = 0; i < 5; i++) await intentar({ 'X-Forwarded-For': '1.2.3.4, 203.0.113.1' });

    const otraIp = await intentar({ 'X-Forwarded-For': '1.2.3.4, 203.0.113.2' });
    const mismaIp = await intentar({ 'X-Forwarded-For': '9.9.9.9, 203.0.113.1' });

    expect(otraIp.status).toBe(401);
    expect(mismaIp.status).toBe(429);
  });
});
