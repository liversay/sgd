import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RelojFalso } from '../falsos/reloj-falso.js';
import {
  CONTRASENA,
  cookieDe,
  correoNuevo,
  crearCuenta,
  estadoDe,
  ORIGEN,
  prepararApi,
  sesionesDe,
} from './auth-prueba.js';
import { consultar, crearBaseDeWorker } from './entorno.js';

const hora = (hhmm: string) => new Date(`2026-12-14T${hhmm}:00Z`);
const iso = (hhmm: string) => hora(hhmm).toISOString();
const INCORRECTA = 'contraseña-incorrecta-123';
const IP = '203.0.113.7';
const UA = 'Navegador de prueba/1.0';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(hora('10:00'));

type Fila = {
  usuario_id: string | null;
  accion: string;
  entidad: string;
  entidad_id: string;
  antes: unknown;
  despues: unknown;
  ip: string | null;
  user_agent: string | null;
  ocurrido_en: Date;
};

// Con TRUST_PROXY la IP sale de X-Forwarded-For: así las peticiones de prueba tienen una IP.
beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp, reloj, confiarEnProxy: true });
});

afterAll(async () => {
  await api?.cerrar();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await consultar(base.urlOwner, 'DROP TRIGGER IF EXISTS falla_evento ON bitacora');
});

async function cuentaNueva() {
  reloj.fijar(hora('10:00'));
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  return { email, id };
}

function iniciar(email: string, password: string, cabeceras: Record<string, string> = {}) {
  return api.app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGEN,
      'X-Forwarded-For': IP,
      'User-Agent': UA,
      ...cabeceras,
    },
    body: JSON.stringify({ email, password }),
  });
}

async function fallar(email: string, veces: number) {
  for (let i = 0; i < veces; i++) expect((await iniciar(email, INCORRECTA)).status).toBe(401);
}

/** Eventos de la cuenta (como entidad o como actor), en el orden de la cadena. */
async function eventosDe(usuarioId: string): Promise<Fila[]> {
  return (await consultar(
    base.urlApp,
    `SELECT * FROM bitacora WHERE entidad_id = '${usuarioId}' OR usuario_id = '${usuarioId}'
     ORDER BY id`,
  )) as Fila[];
}

const accionesDe = async (usuarioId: string) => (await eventosDe(usuarioId)).map((e) => e.accion);

/** Hace fallar, con un trigger de prueba, la inserción de los eventos con esta acción. */
async function fallarEvento(accion: string) {
  await consultar(
    base.urlOwner,
    `CREATE OR REPLACE FUNCTION falla_evento() RETURNS trigger LANGUAGE plpgsql AS $$
     BEGIN
       IF NEW.accion = '${accion}' THEN RAISE EXCEPTION 'evento rechazado por la prueba'; END IF;
       RETURN NEW;
     END $$`,
    `CREATE TRIGGER falla_evento BEFORE INSERT ON bitacora
     FOR EACH ROW EXECUTE FUNCTION falla_evento()`,
  );
}

const bloqueo = (intentos: number, hasta: string | null) => ({
  intentos_fallidos: intentos,
  bloqueado_hasta: hasta,
});

describe('CA-AUT-07: bloqueo por intentos fallidos, con la bitácora', () => {
  it('CA-AUT-07: cinco fallos bloquean hasta las 10:15 con un evento; a las 10:10 no entra; a las 10:16 sí', async () => {
    const { email, id } = await cuentaNueva();

    await fallar(email, 5);

    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 5,
      bloqueado_hasta: hora('10:15'),
    });
    expect(await eventosDe(id)).toEqual([
      expect.objectContaining({
        usuario_id: null,
        accion: 'usuario.bloquear',
        entidad: 'usuario',
        entidad_id: id,
        antes: bloqueo(4, null),
        despues: bloqueo(5, iso('10:15')),
        ip: IP,
        user_agent: UA,
        ocurrido_en: hora('10:00'),
      }),
    ]);

    reloj.fijar(hora('10:10'));
    expect((await iniciar(email, CONTRASENA)).status).toBe(401);
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
    expect(await accionesDe(id)).toEqual(['usuario.bloquear']);

    reloj.fijar(hora('10:16'));
    expect((await iniciar(email, CONTRASENA)).status).toBe(200);
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
    expect((await estadoDe(base.urlApp, id)).intentos_fallidos).toBe(0);
    const eventos = await eventosDe(id);
    expect(eventos.map((e) => e.accion)).toEqual([
      'usuario.bloquear',
      'usuario.desbloquear',
      'sesion.iniciar',
    ]);
    // BR-63: al vencer el plazo, el primer intento desbloquea (y lo cuenta, antes de verificar).
    expect(eventos[1]).toMatchObject({
      usuario_id: null,
      entidad_id: id,
      antes: bloqueo(5, iso('10:15')),
      despues: bloqueo(1, null),
    });
  });

  it('CA-AUT-07: un acceso correcto reinicia el contador y otros 4 fallos no bloquean ni registran', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 4);

    expect((await iniciar(email, CONTRASENA)).status).toBe(200);
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 0,
      bloqueado_hasta: null,
    });
    // El acierto es el quinto intento: la reserva bloquea y el acierto desbloquea (Spec, decisión 1).
    const tras = ['usuario.bloquear', 'usuario.desbloquear', 'sesion.iniciar'];
    expect(await accionesDe(id)).toEqual(tras);
    await fallar(email, 4);

    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 4,
      bloqueado_hasta: null,
    });
    expect(await accionesDe(id)).toEqual(tras);
  });

  it('CA-AUT-07: con 3 fallos, un acceso correcto deja solo sesion.iniciar', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 3);

    expect((await iniciar(email, CONTRASENA)).status).toBe(200);

    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 0,
      bloqueado_hasta: null,
    });
    expect(await accionesDe(id)).toEqual(['sesion.iniciar']);
  });

  it('CA-AUT-07: al vencer el bloqueo, un fallo cuenta desde 1 y deja usuario.desbloquear', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 5);

    reloj.fijar(hora('10:20'));
    await fallar(email, 1);

    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 1,
      bloqueado_hasta: null,
    });
    const eventos = await eventosDe(id);
    expect(eventos.map((e) => e.accion)).toEqual(['usuario.bloquear', 'usuario.desbloquear']);
    expect(eventos[1]).toMatchObject({
      antes: bloqueo(5, iso('10:15')),
      despues: bloqueo(1, null),
      ocurrido_en: hora('10:20'),
    });
  });
});

describe('BR-63: bloqueo y desbloqueo en la bitácora', () => {
  it('BR-63: un quinto intento correcto bloquea, desbloquea e inicia sesión, en ese orden', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 4);

    expect((await iniciar(email, CONTRASENA)).status).toBe(200);

    const eventos = await eventosDe(id);
    expect(eventos.map((e) => e.accion)).toEqual([
      'usuario.bloquear',
      'usuario.desbloquear',
      'sesion.iniciar',
    ]);
    expect(eventos[1]).toMatchObject({
      usuario_id: null,
      antes: bloqueo(5, iso('10:15')),
      despues: bloqueo(0, null),
    });
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 0,
      bloqueado_hasta: null,
    });
  });

  it('BR-63: 10 fallos en paralelo dejan un solo usuario.bloquear', async () => {
    const { email, id } = await cuentaNueva();

    const respuestas = await Promise.all(
      Array.from({ length: 10 }, () => iniciar(email, INCORRECTA)),
    );

    expect(respuestas.map((r) => r.status)).toEqual(Array(10).fill(401));
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 5,
      bloqueado_hasta: hora('10:15'),
    });
    expect(await accionesDe(id)).toEqual(['usuario.bloquear']);
  });

  it('BR-63: 15 incorrectas y 1 correcta en paralelo dejan un bloqueo como mucho, y su desbloqueo si entró', async () => {
    const { email, id } = await cuentaNueva();

    const estados = (
      await Promise.all([
        ...Array.from({ length: 15 }, () => iniciar(email, INCORRECTA)),
        iniciar(email, CONTRASENA),
      ])
    ).map((r) => r.status);

    expect(estados.slice(0, 15)).toEqual(Array(15).fill(401));
    const acciones = await accionesDe(id);
    if (estados[15] === 200) {
      expect(acciones.filter((a) => a === 'sesion.iniciar')).toHaveLength(1);
      expect(acciones.filter((a) => a === 'usuario.bloquear').length).toBeLessThanOrEqual(1);
      expect(acciones.filter((a) => a === 'usuario.desbloquear')).toHaveLength(
        acciones.filter((a) => a === 'usuario.bloquear').length,
      );
      expect(await estadoDe(base.urlApp, id)).toEqual({
        intentos_fallidos: 0,
        bloqueado_hasta: null,
      });
    } else {
      expect(estados[15]).toBe(401);
      expect(acciones).toEqual(['usuario.bloquear']);
    }
  });
});

describe('BR-70: el evento va en la misma transacción que el cambio', () => {
  it('BR-70: si el evento de bloqueo no se puede registrar, el contador no cambia y las sesiones siguen', async () => {
    const { email, id } = await cuentaNueva();
    expect((await iniciar(email, CONTRASENA)).status).toBe(200);
    await fallar(email, 4);
    await fallarEvento('usuario.bloquear');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const respuesta = await iniciar(email, INCORRECTA);

    expect(respuesta.status).toBe(500);
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 4,
      bloqueado_hasta: null,
    });
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
    expect(await accionesDe(id)).toEqual(['sesion.iniciar']);
    const log = error.mock.calls.flat().map(String).join('\n');
    expect(log).toContain('ErrorAlRegistrar');
    expect(log).not.toContain(email);
    expect(log).not.toContain(INCORRECTA);
  });

  it('BR-70: si sesion.iniciar no se puede registrar, no queda sesión, ni cookie, ni reinicio', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 2);
    await fallarEvento('sesion.iniciar');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const respuesta = await iniciar(email, CONTRASENA);

    expect(respuesta.status).toBe(500);
    expect(await respuesta.json()).toMatchObject({ error: { codigo: 'ERROR_INTERNO' } });
    expect(respuesta.headers.getSetCookie()).toEqual([]);
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
    // Queda el intento que contó la reserva: el reinicio iba en la transacción que falló.
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 3,
      bloqueado_hasta: null,
    });
    expect(await eventosDe(id)).toEqual([]);
    const log = error.mock.calls.flat().map(String).join('\n');
    expect(log).toContain('ErrorAlRegistrar');
    expect(log).not.toContain(email);
  });

  it('BR-70: si falla en un quinto intento correcto, la cuenta queda bloqueada como la dejó la reserva', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 4);
    await fallarEvento('sesion.iniciar');
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const respuesta = await iniciar(email, CONTRASENA);

    expect(respuesta.status).toBe(500);
    expect(respuesta.headers.getSetCookie()).toEqual([]);
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 5,
      bloqueado_hasta: hora('10:15'),
    });
    expect(await accionesDe(id)).toEqual(['usuario.bloquear']);
  });
});

describe('sesion.iniciar', () => {
  it('BR-70: lleva el actor, el id de la sesión, la IP y el user agent, y nunca el token', async () => {
    const { email, id } = await cuentaNueva();

    const respuesta = await iniciar(email, CONTRASENA);

    expect(respuesta.status).toBe(200);
    const [sesion] = await consultar(
      base.urlApp,
      `SELECT id, token FROM session WHERE user_id = '${id}'`,
    );
    const eventos = await eventosDe(id);
    expect(eventos).toEqual([
      expect.objectContaining({
        usuario_id: id,
        accion: 'sesion.iniciar',
        entidad: 'session',
        entidad_id: sesion!.id,
        ip: IP,
        user_agent: UA,
      }),
    ]);
    expect(cookieDe(respuesta)).toContain(sesion!.token as string);
    expect(JSON.stringify(eventos)).not.toContain(sesion!.token as string);
  });

  it('TEC: un X-Forwarded-For basura o enorme con TRUST_PROXY no impide iniciar sesión', async () => {
    const { email, id } = await cuentaNueva();
    const basura = `1.2.3.4, <script>alert(1)</script> ${'x'.repeat(4000)}`;

    const respuesta = await iniciar(email, CONTRASENA, {
      'X-Forwarded-For': basura,
      // Las cabeceras solo admiten Latin-1: «Ñ» ocupa dos bytes en UTF-8.
      'User-Agent': 'Ñ'.repeat(300),
    });

    expect(respuesta.status).toBe(200);
    expect(await eventosDe(id)).toEqual([
      expect.objectContaining({
        accion: 'sesion.iniciar',
        ip: null,
        user_agent: 'Ñ'.repeat(255),
      }),
    ]);
  });
});

describe('CA-BIT-02: la API no ofrece cómo editar ni borrar la bitácora', () => {
  it('CA-BIT-02: con sesión, PUT, PATCH y DELETE sobre un evento responden 404 y no cambian nada', async () => {
    const { email, id } = await cuentaNueva();
    const cookie = cookieDe(await iniciar(email, CONTRASENA));
    const antes = await eventosDe(id);
    const [evento] = await consultar(
      base.urlApp,
      `SELECT id FROM bitacora WHERE usuario_id = '${id}'`,
    );

    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const respuesta = await api.app.request(`/api/v1/bitacora/${String(evento!.id)}`, {
        method,
        headers: { Cookie: cookie, Origin: ORIGEN },
      });
      expect(respuesta.status).toBe(404);
    }
    expect(await eventosDe(id)).toEqual(antes);
  });
});
