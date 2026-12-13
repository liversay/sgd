import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CONTRASENA,
  cookieDe,
  correoNuevo,
  crearCuenta,
  ORIGEN,
  prepararApi,
  sesionesDe,
} from './auth-prueba.js';
import { consultar, crearBaseDeWorker } from './entorno.js';

const INCORRECTA = 'contraseña-incorrecta-123';
const IP = '203.0.113.7';
const UA = 'Navegador de prueba/1.0';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;

// Con TRUST_PROXY la IP sale de X-Forwarded-For: así las peticiones de prueba tienen una IP.
beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp, confiarEnProxy: true });
});

afterAll(async () => {
  await api?.cerrar();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await consultar(
    base.urlOwner,
    'DROP TRIGGER IF EXISTS falla_evento ON bitacora',
    'DROP TRIGGER IF EXISTS falla_borrado ON session',
  );
});

function pedir(
  ruta: string,
  { cuerpo, cabeceras = {} }: { cuerpo?: string; cabeceras?: Record<string, string> } = {},
  destino = api,
) {
  return destino.app.request(`/api/auth/${ruta}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: ORIGEN,
      'X-Forwarded-For': IP,
      'User-Agent': UA,
      ...cabeceras,
    },
    body: cuerpo,
  });
}

const iniciar = (email: unknown, password: unknown, destino = api, ip = IP) =>
  pedir(
    'sign-in/email',
    { cuerpo: JSON.stringify({ email, password }), cabeceras: { 'X-Forwarded-For': ip } },
    destino,
  );

const cerrar = (cookie?: string) =>
  pedir('sign-out', { cuerpo: '{}', cabeceras: cookie ? { Cookie: cookie } : {} });

async function entrar() {
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  const respuesta = await iniciar(email, CONTRASENA);
  expect(respuesta.status).toBe(200);
  const [sesion] = await consultar(
    base.urlApp,
    `SELECT id, token FROM session WHERE user_id = '${id}'`,
  );
  return {
    id,
    email,
    cookie: cookieDe(respuesta),
    sesionId: sesion!.id as string,
    token: sesion!.token as string,
  };
}

const cierresDe = (usuarioId: string) =>
  consultar(
    base.urlApp,
    `SELECT * FROM bitacora WHERE usuario_id = '${usuarioId}' AND accion = 'sesion.cerrar'
     ORDER BY id`,
  );

/** La cookie de sesión se borra con un `Set-Cookie` que vence ya. */
const borraLaCookie = (respuesta: Response) =>
  respuesta.headers
    .getSetCookie()
    .some((c) => c.includes('session_token=;') && c.includes('Max-Age=0'));

/** Hace fallar, con un trigger de prueba, el borrado de sesiones o la inserción de eventos. */
async function fallar(nombre: 'falla_borrado' | 'falla_evento', momento: string) {
  await consultar(
    base.urlOwner,
    `CREATE OR REPLACE FUNCTION fallo_provocado() RETURNS trigger LANGUAGE plpgsql AS
       $$ BEGIN RAISE EXCEPTION 'fallo provocado por la prueba'; END $$`,
    `CREATE TRIGGER ${nombre} BEFORE ${momento} FOR EACH ROW EXECUTE FUNCTION fallo_provocado()`,
  );
}

const textoDe = (espia: { mock: { calls: unknown[][] } }) =>
  espia.mock.calls.flat().map(String).join('\n');

describe('sesion.cerrar', () => {
  it('BR-70: cerrar sesión deja el evento con actor, sesión, IP y user agent, sin el token', async () => {
    const { id, cookie, sesionId, token } = await entrar();

    const respuesta = await cerrar(cookie);

    expect(respuesta.status).toBe(200);
    expect(borraLaCookie(respuesta)).toBe(true);
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
    const eventos = await cierresDe(id);
    expect(eventos).toEqual([
      expect.objectContaining({
        usuario_id: id,
        entidad: 'session',
        entidad_id: sesionId,
        ip: IP,
        user_agent: UA,
      }),
    ]);
    expect(JSON.stringify(eventos)).not.toContain(token);
  });

  it('BR-70: sin sesión, o repitiendo el cierre, no hay evento nuevo', async () => {
    const { id, cookie } = await entrar();
    await cerrar(cookie);
    const contar = async () =>
      (await consultar(base.urlApp, 'SELECT count(*)::int AS n FROM bitacora'))[0]!.n;
    const antes = await contar();

    expect((await cerrar()).status).toBe(200);
    expect((await cerrar('better-auth.session_token=inventada.firma')).status).toBe(200);
    expect((await cerrar(cookie)).status).toBe(200);

    expect(await contar()).toBe(antes);
    expect(await cierresDe(id)).toHaveLength(1);
  });

  it('BR-70: si la base falla al borrar la sesión, no queda sesion.cerrar', async () => {
    const { id, cookie } = await entrar();
    await fallar('falla_borrado', 'DELETE ON session');
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const respuesta = await cerrar(cookie);

    expect(respuesta.status).toBe(200);
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
    expect(await cierresDe(id)).toEqual([]);
  });

  it('BR-70: si el evento no se puede registrar, la sesión queda cerrada igual y el log va sin datos', async () => {
    const { id, email, cookie, token } = await entrar();
    await fallar('falla_evento', 'INSERT ON bitacora');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const respuesta = await cerrar(cookie);

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({ success: true });
    expect(borraLaCookie(respuesta)).toBe(true);
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
    expect(await cierresDe(id)).toEqual([]);
    const log = textoDe(error);
    expect(log).toMatch(/\[[0-9a-f-]{36}\] No se pudo registrar el cierre de sesión/);
    expect(log).toContain('ErrorAlRegistrar');
    expect(log).not.toContain(token);
    expect(log).not.toContain(email);
  });
});

describe('log de inicios de sesión rechazados', () => {
  const RECHAZO = 'Inicio de sesión rechazado';

  /** La respuesta de `accion` y las líneas de rechazo que escribió. */
  async function rechazosDe(accion: () => Response | Promise<Response>) {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const respuesta = await accion();
    const lineas = aviso.mock.calls
      .map((argumentos) => argumentos.map(String).join(' '))
      .filter((linea) => linea.includes(RECHAZO));
    aviso.mockRestore();
    return { respuesta, lineas };
  }

  async function cuenta(opciones: { activo?: boolean; perfil?: boolean } = {}) {
    const email = correoNuevo();
    const id = await crearCuenta(api.auth, base.urlApp, { email, ...opciones });
    return { email, id };
  }

  async function esperarLinea(
    accion: () => Response | Promise<Response>,
    usuario: string,
    ...ocultos: string[]
  ) {
    const { respuesta, lineas } = await rechazosDe(accion);

    expect(respuesta.status).toBe(401);
    expect(lineas).toEqual([
      `[${respuesta.headers.get('X-Request-Id')}] ${RECHAZO}: ip=${IP} usuario=${usuario}`,
    ]);
    for (const oculto of ocultos) expect(lineas[0]).not.toContain(oculto);
  }

  it('TEC: una contraseña incorrecta deja una línea con IP, X-Request-Id y usuario', async () => {
    const { email, id } = await cuenta();

    await esperarLinea(() => iniciar(email, INCORRECTA), id, email, INCORRECTA);
  });

  it('TEC: un correo inexistente deja una línea sin usuario ni correo', async () => {
    const email = correoNuevo();

    await esperarLinea(() => iniciar(email, INCORRECTA), 'desconocido', email, INCORRECTA);
  });

  it('TEC: una cuenta bloqueada (rechazo antes de verificar) también se registra', async () => {
    const { email, id } = await cuenta();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 5; i++) await iniciar(email, INCORRECTA);
    vi.restoreAllMocks();

    await esperarLinea(() => iniciar(email, CONTRASENA), id, email, CONTRASENA);
  });

  it.each([
    ['inactiva', { activo: false }],
    ['sin perfil', { perfil: false }],
  ])('TEC: una cuenta %s también se registra', async (_, opciones) => {
    const { email, id } = await cuenta(opciones);

    await esperarLinea(() => iniciar(email, CONTRASENA), id, email, CONTRASENA);
  });

  it('TEC: un cuerpo no válido también se registra', async () => {
    const { email, id } = await cuenta();

    await esperarLinea(() => iniciar(email, 12345), id, email);
    await esperarLinea(() => iniciar(undefined, INCORRECTA), 'desconocido', INCORRECTA);
  });

  it('TEC: una IP basura no llega al log', async () => {
    const { lineas } = await rechazosDe(() =>
      iniciar(correoNuevo(), INCORRECTA, api, 'basura usuario=otro'),
    );

    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toContain('ip=desconocida usuario=desconocido');
  });

  it('TEC: un inicio correcto y un origen ajeno (403) no dejan línea', async () => {
    const { email } = await cuenta();

    expect((await rechazosDe(() => iniciar(email, CONTRASENA))).lineas).toEqual([]);
    const ajeno = await rechazosDe(() =>
      pedir('sign-in/email', {
        cuerpo: JSON.stringify({ email, password: INCORRECTA }),
        cabeceras: { Origin: 'https://ajeno.example' },
      }),
    );

    expect(ajeno.respuesta.status).toBe(403);
    expect(ajeno.lineas).toEqual([]);
  });

  it('TEC: el 429 del límite no deja línea', async () => {
    const limitada = prepararApi({ urlApp: base.urlApp, confiarEnProxy: true, limiteActivo: true });
    const ip = '198.51.100.23';
    try {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      for (let i = 0; i < 5; i++) {
        expect((await iniciar(correoNuevo(), INCORRECTA, limitada, ip)).status).toBe(401);
      }
      vi.restoreAllMocks();

      const { respuesta, lineas } = await rechazosDe(() =>
        iniciar(correoNuevo(), INCORRECTA, limitada, ip),
      );

      expect(respuesta.status).toBe(429);
      expect(lineas).toEqual([]);
    } finally {
      await limitada.cerrar();
    }
  });
});
