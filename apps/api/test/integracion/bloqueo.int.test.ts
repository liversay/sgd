import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RepositorioUsuariosDrizzle } from '../../src/infraestructura/auth/repositorio-usuarios.js';
import { ParametrosEnMemoria } from '../falsos/parametros-en-memoria.js';
import { RelojFalso } from '../falsos/reloj-falso.js';
import {
  CONTRASENA,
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

const hora = (hhmm: string) => new Date(`2026-12-14T${hhmm}:00Z`);
const INCORRECTA = 'contraseña-incorrecta-123';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(hora('10:00'));

// El limitador está apagado: 5 fallos y un acceso correcto en el mismo minuto chocarían con él.
beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp, reloj });
});

afterAll(async () => {
  await api?.cerrar();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function cuentaNueva() {
  reloj.fijar(hora('10:00'));
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  return { email, id };
}

/** Detiene a quien la cruza hasta que se abra, y avisa cuando alguien llega. */
function compuerta() {
  let llegar!: () => void;
  let abrir!: () => void;
  const alguienEspera = new Promise<void>((resolver) => (llegar = resolver));
  const paso = new Promise<void>((resolver) => (abrir = resolver));
  return {
    alguienEspera,
    abrir: () => abrir(),
    cruzar: () => {
      llegar();
      return paso;
    },
  };
}

async function fallar(email: string, veces: number) {
  for (let i = 0; i < veces; i++) {
    expect((await iniciarSesion(api.app, email, INCORRECTA)).status).toBe(401);
  }
}

describe('bloqueo por intentos fallidos (BR-64)', () => {
  it('BR-64: cinco fallos bloquean la cuenta hasta las 10:15', async () => {
    const { email, id } = await cuentaNueva();

    await fallar(email, 4);
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 4,
      bloqueado_hasta: null,
    });
    await fallar(email, 1);

    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 5,
      bloqueado_hasta: hora('10:15'),
    });
  });

  it('BR-64: con el bloqueo vigente la contraseña correcta se rechaza igual que una incorrecta', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 5);
    const otra = await cuentaNueva();

    reloj.fijar(hora('10:10'));
    const bloqueada = await huella(await iniciarSesion(api.app, email, CONTRASENA));
    const incorrecta = await huella(await iniciarSesion(api.app, otra.email, INCORRECTA));

    expect(bloqueada).toEqual(incorrecta);
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
    // Un intento con la cuenta bloqueada no mueve el bloqueo.
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 5,
      bloqueado_hasta: hora('10:15'),
    });
  });

  it('BR-64: al vencer el bloqueo, la contraseña correcta abre sesión y reinicia el contador', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 5);

    reloj.fijar(hora('10:16'));
    const respuesta = await iniciarSesion(api.app, email, CONTRASENA);

    expect(respuesta.status).toBe(200);
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 0,
      bloqueado_hasta: null,
    });
  });

  it('BR-64: al vencer el bloqueo, un fallo vuelve a contar desde 1', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 5);

    reloj.fijar(hora('10:16'));
    await fallar(email, 1);

    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 1,
      bloqueado_hasta: null,
    });
  });

  it('BR-64: un acceso correcto reinicia el contador y otros 4 fallos no bloquean', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 4);

    expect((await iniciarSesion(api.app, email, CONTRASENA)).status).toBe(200);
    expect((await estadoDe(base.urlApp, id)).intentos_fallidos).toBe(0);
    await fallar(email, 4);

    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 4,
      bloqueado_hasta: null,
    });
  });

  it('BR-64: los fallos con el correo en mayúsculas y con espacios cuentan para la misma cuenta', async () => {
    const { email, id } = await cuentaNueva();

    await fallar(email.toUpperCase(), 2);
    await fallar(`  ${email}  `, 3);
    const respuesta = await iniciarSesion(api.app, ` ${email.toUpperCase()}`, CONTRASENA);

    expect(respuesta.status).toBe(401);
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 5,
      bloqueado_hasta: hora('10:15'),
    });
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
  });

  it('BR-64: 10 fallos en paralelo bloquean la cuenta sin errores, sin perder ni pasar el contador', async () => {
    const { email, id } = await cuentaNueva();

    const respuestas = await Promise.all(
      Array.from({ length: 10 }, () => iniciarSesion(api.app, email, INCORRECTA)),
    );

    expect(respuestas.map((r) => r.status)).toEqual(Array(10).fill(401));
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 5,
      bloqueado_hasta: hora('10:15'),
    });
  });

  it('BR-64: si el quinto intento trae la contraseña correcta, entra y reinicia el contador', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 4);

    const respuesta = await iniciarSesion(api.app, email, CONTRASENA);

    expect(respuesta.status).toBe(200);
    expect(await estadoDe(base.urlApp, id)).toEqual({
      intentos_fallidos: 0,
      bloqueado_hasta: null,
    });
  });

  it('BR-64: con 15 contraseñas incorrectas y 1 correcta en paralelo se verifican como mucho 5', async () => {
    const { email, id } = await cuentaNueva();
    const verificar = vi.spyOn((await api.auth.$context).password, 'verify');

    const intentos = [
      ...Array.from({ length: 15 }, () => iniciarSesion(api.app, email, INCORRECTA)),
      iniciarSesion(api.app, email, CONTRASENA),
    ];
    const estados = (await Promise.all(intentos)).map((r) => r.status);

    expect(verificar.mock.calls.length).toBeLessThanOrEqual(5);
    expect(estados.slice(0, 15)).toEqual(Array(15).fill(401));
    const estado = await estadoDe(base.urlApp, id);
    if (estados[15] === 200) {
      // La correcta estuvo entre los 5 intentos permitidos: entra y reinicia.
      expect(estado).toEqual({ intentos_fallidos: 0, bloqueado_hasta: null });
      expect(await sesionesDe(base.urlApp, id)).toBe(1);
    } else {
      expect(estados[15]).toBe(401);
      expect(estado).toEqual({ intentos_fallidos: 5, bloqueado_hasta: hora('10:15') });
      expect(await sesionesDe(base.urlApp, id)).toBe(0);
    }
  });

  it('BR-64: un fallo que termina tarde no revoca la sesión del quinto intento correcto', async () => {
    const { email, id } = await cuentaNueva();
    await fallar(email, 3);

    // El 4.º (incorrecto) se detiene al verificar y el 5.º (correcto) antes de reiniciar el
    // contador: la cuenta figura bloqueada y la sesión del 5.º ya existe.
    const fallo = compuerta();
    const reinicio = compuerta();
    const { password } = await api.auth.$context;
    const verificar = password.verify;
    vi.spyOn(password, 'verify').mockImplementation(async (datos) => {
      if (datos.password === INCORRECTA) await fallo.cruzar();
      return verificar(datos);
    });
    const guardar = RepositorioUsuariosDrizzle.prototype.guardarEstado;
    vi.spyOn(RepositorioUsuariosDrizzle.prototype, 'guardarEstado').mockImplementation(
      async function (this: RepositorioUsuariosDrizzle, tx, usuarioId, anterior, nuevo) {
        if (nuevo.intentosFallidos === 0) await reinicio.cruzar();
        return guardar.call(this, tx, usuarioId, anterior, nuevo);
      },
    );

    const cuarto = iniciarSesion(api.app, email, INCORRECTA);
    await fallo.alguienEspera;
    const quinto = iniciarSesion(api.app, email, CONTRASENA);
    await reinicio.alguienEspera;
    fallo.abrir();
    expect((await cuarto).status).toBe(401);
    reinicio.abrir();

    expect((await quinto).status).toBe(200);
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
  });

  it('BR-64: al bloquearse la cuenta se revocan sus sesiones abiertas (docs/06 §2.5)', async () => {
    const { email, id } = await cuentaNueva();
    const cookie = cookieDe(await iniciarSesion(api.app, email, CONTRASENA));
    expect(await sesionesDe(base.urlApp, id)).toBe(1);

    await fallar(email, 4);
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
    await fallar(email, 1);

    expect(await sesionesDe(base.urlApp, id)).toBe(0);
    const sesion = await api.app.request('/api/auth/get-session', { headers: { Cookie: cookie } });
    expect(await sesion.json()).toBeNull();
  });

  it('BR-64: si el quinto intento falla con un error ajeno a la API, igual revoca las sesiones', async () => {
    const { email, id } = await cuentaNueva();
    expect((await iniciarSesion(api.app, email, CONTRASENA)).status).toBe(200);
    await fallar(email, 4);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn((await api.auth.$context).password, 'verify').mockRejectedValue(
      new Error('fallo del controlador'),
    );

    expect((await iniciarSesion(api.app, email, INCORRECTA)).status).toBe(500);

    expect((await estadoDe(base.urlApp, id)).bloqueado_hasta).toEqual(hora('10:15'));
    expect(await sesionesDe(base.urlApp, id)).toBe(0);
  });

  it('BR-64: el quinto intento correcto cierra las sesiones anteriores y conserva la suya', async () => {
    const { email, id } = await cuentaNueva();
    const anterior = cookieDe(await iniciarSesion(api.app, email, CONTRASENA));
    await fallar(email, 4);

    const nueva = cookieDe(await iniciarSesion(api.app, email, CONTRASENA));

    const sesionDe = async (cookie: string) =>
      (await api.app.request('/api/auth/get-session', { headers: { Cookie: cookie } })).json();
    expect(await sesionDe(anterior)).toBeNull();
    expect(await sesionDe(nueva)).not.toBeNull();
    expect(await sesionesDe(base.urlApp, id)).toBe(1);
  });

  it('BR-90: el máximo de intentos y los minutos de bloqueo salen del puerto Parametros', async () => {
    const otraApi = prepararApi({
      urlApp: base.urlApp,
      reloj,
      parametros: new ParametrosEnMemoria({ loginMaxIntentos: 2, loginBloqueoMinutos: 30 }),
    });
    try {
      const { email, id } = await cuentaNueva();
      for (let i = 0; i < 2; i++) await iniciarSesion(otraApi.app, email, INCORRECTA);

      expect(await estadoDe(base.urlApp, id)).toEqual({
        intentos_fallidos: 2,
        bloqueado_hasta: hora('10:30'),
      });
    } finally {
      await otraApi.cerrar();
    }
  });
});
