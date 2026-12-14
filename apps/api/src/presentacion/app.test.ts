import type { ServicioFlujos } from '../aplicacion/flujos/servicio-flujos.js';
import type { ServicioNotificaciones } from '../aplicacion/notificaciones/servicio-notificaciones.js';
import type { ServicioAuditoria } from '../aplicacion/auditoria/servicio-auditoria.js';
import type { ServicioExpedientes } from '../aplicacion/expedientes/servicio-expedientes.js';
import type { ServicioSig } from '../aplicacion/sig/servicio-sig.js';
import type { ServicioConsulta } from '../aplicacion/tramitacion/servicio-consulta.js';
import type { ServicioSeguimiento } from '../aplicacion/tramitacion/servicio-seguimiento.js';
import type { ServicioTramitacion } from '../aplicacion/tramitacion/servicio-tramitacion.js';
import type { ServicioDocumentos } from '../aplicacion/documentos/servicio-documentos.js';
import type { ServicioExtraccion } from '../aplicacion/extraccion/servicio-extraccion.js';
import type { ServicioUsuarios } from '../aplicacion/usuarios/servicio-usuarios.js';
import type { ServicioCatalogos } from '../aplicacion/catalogos/servicio-catalogos.js';
import type { ServicioConfiguracion } from '../aplicacion/configuracion/servicio-configuracion.js';
import type { ServicioTipos } from '../aplicacion/tipos/servicio-tipos.js';
import type { ServicioSeguridad } from '../aplicacion/seguridad/servicio-seguridad.js';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { respuestaErrorSchema, respuestaSaludSchema } from '@sgd/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { authSinBase } from '../../test/falsos/auth-sin-base.js';
import { BitacoraEnMemoria } from '../../test/falsos/bitacora-en-memoria.js';
import { RepositorioPerfilesEnMemoria } from '../../test/falsos/repositorio-perfiles-en-memoria.js';
import { RepositorioPermisosEnMemoria } from '../../test/falsos/repositorio-permisos-en-memoria.js';
import { VerificadorBaseDatosFalso } from '../../test/falsos/verificador-base-datos-falso.js';
import type { Auth } from '../infraestructura/auth/crear-auth.js';
import { crearApp } from './app.js';

const auth = authSinBase();
const ORIGEN = 'http://localhost:3000';
const bitacora = new BitacoraEnMemoria();
const sinSesion = {
  auth,
  auditoria: { unidadDeTrabajo: bitacora, bitacora },
  permisos: new RepositorioPermisosEnMemoria(),
  seguridad: {} as ServicioSeguridad,
  catalogos: {} as ServicioCatalogos,
  tipos: {} as ServicioTipos,
  extraccion: {} as ServicioExtraccion,
  documentos: {} as ServicioDocumentos,
  flujos: {} as ServicioFlujos,
  tramitacion: {} as ServicioTramitacion,
  seguimiento: {} as ServicioSeguimiento,
  consulta: {} as ServicioConsulta,
  sig: {} as ServicioSig,
  expedientes: {} as ServicioExpedientes,
  integridad: {} as ServicioAuditoria,
  notificaciones: {} as ServicioNotificaciones,
  repositorioTipos: { tipoPorId: async () => null },
  configuracion: {} as ServicioConfiguracion,
  usuarios: {} as ServicioUsuarios,
  perfiles: new RepositorioPerfilesEnMemoria({
    id: 'u1',
    nombreCompleto: 'Ana Pérez',
    cargo: null,
    activo: true,
    areaId: null,
    debeCambiarContrasena: false,
  }),
  origenesConfiables: [ORIGEN],
};
// Una sesión vigente sin pasar por la base: solo se reemplaza la consulta de la sesión.
const conSesion = {
  ...sinSesion,
  auth: {
    ...auth,
    api: {
      getSession: async () => ({
        headers: new Headers(),
        response: { user: { id: 'u1' }, session: { id: 's1' } },
      }),
    },
  } as unknown as Auth,
};

// Los fallos se escriben en el log; se silencia para no ensuciar la salida.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const appDisponible = () =>
  crearApp({ ...sinSesion, verificadorBd: VerificadorBaseDatosFalso.disponible() });

const appConSesion = () =>
  crearApp({ ...conSesion, verificadorBd: VerificadorBaseDatosFalso.disponible() });

const appCaida = (error?: Error) =>
  crearApp({ ...sinSesion, verificadorBd: VerificadorBaseDatosFalso.caida(error) });

describe('GET /api/v1/salud', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('TEC: responde 200 con el estado de la API y de la base de datos', async () => {
    const respuesta = await appDisponible().request('/api/v1/salud');

    expect(respuesta.status).toBe(200);
    expect(respuestaSaludSchema.parse(await respuesta.json())).toEqual({
      datos: { estado: 'ok', baseDatos: 'ok' },
    });
    expect(respuesta.headers.get('X-Request-Id')).toBeTruthy();
  });

  it('TEC: responde 503 sin detalles internos si la base de datos falla', async () => {
    const error = new Error('password authentication failed for user "sgd_app" at db:5432');

    const respuesta = await appCaida(error).request('/api/v1/salud');
    const texto = await respuesta.text();
    const cuerpo = respuestaErrorSchema.parse(JSON.parse(texto));

    expect(respuesta.status).toBe(503);
    expect(cuerpo.error.codigo).toBe('SERVICIO_NO_DISPONIBLE');
    expect(cuerpo.error.mensaje).toBe('La base de datos no responde.');
    expect(texto).not.toContain('sgd_app');
    expect(texto).not.toContain('5432');
    expect(respuesta.headers.get('X-Request-Id')).toBe(cuerpo.error.traceId);
  });

  it('TEC: por defecto espera 2000 ms a la base de datos antes de responder 503', async () => {
    vi.useFakeTimers();
    const app = crearApp({ ...sinSesion, verificadorBd: VerificadorBaseDatosFalso.colgada() });
    let estado: number | undefined;
    const peticion = Promise.resolve(app.request('/api/v1/salud')).then((respuesta) => {
      estado = respuesta.status;
    });

    await vi.advanceTimersByTimeAsync(1999);
    expect(estado).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    await peticion;
    expect(estado).toBe(503);
  });

  it('TEC: respeta el tiempo máximo de salud configurado', async () => {
    const app = crearApp({
      ...sinSesion,
      verificadorBd: VerificadorBaseDatosFalso.colgada(),
      tiempoMaximoSaludMs: 20,
    });

    const respuesta = await app.request('/api/v1/salud');

    expect(respuesta.status).toBe(503);
  });
});

describe('registro de fallos en el log del servidor', () => {
  it('TEC: escribe la causa de la salud fallida, sin enviarla en la respuesta', async () => {
    const error = new Error('password authentication failed for user "sgd_app"');

    const respuesta = await appCaida(error).request('/api/v1/salud');

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining(respuesta.headers.get('X-Request-Id')!),
      error,
    );
    expect(await respuesta.text()).not.toContain('password');
  });

  it('TEC: escribe que se agotó el tiempo de espera de la base de datos', async () => {
    const app = crearApp({
      ...sinSesion,
      verificadorBd: VerificadorBaseDatosFalso.colgada(),
      tiempoMaximoSaludMs: 20,
    });

    await app.request('/api/v1/salud');

    expect(console.error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ message: 'La base de datos no respondió en 20 ms' }),
    );
  });
});

describe('errores no controlados', () => {
  it('TEC: responde 500 ERROR_INTERNO sin detalles y lo escribe en el log', async () => {
    const error = new Error('detalle interno: relation "usuario" does not exist');
    const app = appConSesion();
    app.get('/api/v1/falla', () => {
      throw error;
    });

    const respuesta = await app.request('/api/v1/falla');
    const texto = await respuesta.text();

    expect(respuesta.status).toBe(500);
    const cuerpo = respuestaErrorSchema.parse(JSON.parse(texto));
    expect(cuerpo.error.codigo).toBe('ERROR_INTERNO');
    expect(texto).not.toContain('detalle interno');
    expect(texto).not.toContain('usuario');
    expect(respuesta.headers.get('X-Request-Id')).toBe(cuerpo.error.traceId);
    expect(respuesta.headers.get('Cache-Control')).toBe('no-store');
    expect(respuesta.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining(cuerpo.error.traceId),
      error,
    );
  });
});

describe('X-Request-Id', () => {
  it('TEC: lo genera el servidor e ignora el que envíe el cliente', async () => {
    const respuesta = await appDisponible().request('/api/v1/no-existe', {
      headers: { 'X-Request-Id': 'id-del-cliente' },
    });
    const cuerpo = respuestaErrorSchema.parse(await respuesta.json());

    expect(cuerpo.error.traceId).not.toBe('id-del-cliente');
    expect(respuesta.headers.get('X-Request-Id')).toBe(cuerpo.error.traceId);
  });
});

describe('rutas inexistentes', () => {
  it('CA-AUT-03: sin sesión, una ruta inexistente de /api/v1 responde 401', async () => {
    const respuesta = await appDisponible().request('/api/v1/no-existe');
    const cuerpo = respuestaErrorSchema.parse(await respuesta.json());

    expect(respuesta.status).toBe(401);
    expect(cuerpo.error.codigo).toBe('NO_AUTENTICADO');
  });

  it('TEC: con sesión, responde 404 en JSON con el formato de error', async () => {
    const respuesta = await appConSesion().request('/api/v1/no-existe');
    const cuerpo = respuestaErrorSchema.parse(await respuesta.json());

    expect(respuesta.status).toBe(404);
    expect(respuesta.headers.get('Content-Type')).toContain('application/json');
    expect(cuerpo.error.codigo).toBe('NO_ENCONTRADO');
    expect(respuesta.headers.get('X-Request-Id')).toBe(cuerpo.error.traceId);
  });
});

describe('SPA compilada (DIR_ESTATICOS)', () => {
  const html = '<!doctype html><title>SPA de prueba</title>';
  const js = 'console.log("asset de prueba");';
  let raiz: string;
  let dirEstaticos: string;

  beforeAll(() => {
    raiz = mkdtempSync(join(tmpdir(), 'sgd-estaticos-'));
    dirEstaticos = join(raiz, 'dist');
    mkdirSync(join(dirEstaticos, 'assets'), { recursive: true });
    writeFileSync(join(dirEstaticos, 'index.html'), html);
    writeFileSync(join(dirEstaticos, 'assets', 'app.js'), js);
    writeFileSync(join(raiz, 'secreto.txt'), 'fuera de la carpeta');
  });

  afterAll(() => {
    rmSync(raiz, { recursive: true, force: true });
  });

  const conSpa = () =>
    crearApp({ ...conSesion, verificadorBd: VerificadorBaseDatosFalso.disponible(), dirEstaticos });

  it.each(['/', '/cualquier/ruta', '/apiario'])('TEC: responde index.html en %s', async (ruta) => {
    const respuesta = await conSpa().request(ruta);

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('Content-Type')).toContain('text/html');
    expect(await respuesta.text()).toBe(html);
  });

  it('TEC: sirve un asset existente con su tipo', async () => {
    const respuesta = await conSpa().request('/assets/app.js');

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('Content-Type')).toContain('javascript');
    expect(await respuesta.text()).toBe(js);
  });

  it.each([
    ['GET', '/api'],
    ['GET', '/api/otra'],
    ['GET', '/api/v1/no-existe'],
    ['GET', '/assets/no-existe.js'],
    ['POST', '/cualquier/ruta'],
  ])('TEC: %s %s responde 404 en JSON, no la SPA', async (method, ruta) => {
    const respuesta = await conSpa().request(ruta, { method, headers: { Origin: ORIGEN } });

    expect(respuesta.status).toBe(404);
    expect(respuestaErrorSchema.parse(await respuesta.json()).error.codigo).toBe('NO_ENCONTRADO');
  });

  it('TEC: la salud sigue respondiendo', async () => {
    const respuesta = await conSpa().request('/api/v1/salud');

    expect(respuesta.status).toBe(200);
    expect(respuestaSaludSchema.safeParse(await respuesta.json()).success).toBe(true);
  });

  it.each(['/', '/cualquier/ruta', '/assets/app.js'])(
    'TEC: %s lleva las cabeceras de seguridad',
    async (ruta) => {
      const respuesta = await conSpa().request(ruta);

      expect(respuesta.status).toBe(200);
      expect(respuesta.headers.get('Content-Security-Policy')).toContain("script-src 'self';");
      expect(respuesta.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(respuesta.headers.get('X-Frame-Options')).toBe('DENY');
      expect(respuesta.headers.get('X-Request-Id')).toBeTruthy();
    },
  );

  it.each(['/..%2fsecreto.txt', '/assets/..%2f..%2fsecreto.txt'])(
    'TEC: no entrega archivos fuera de la carpeta (%s)',
    async (ruta) => {
      const respuesta = await conSpa().request(ruta);

      expect(await respuesta.text()).not.toContain('fuera de la carpeta');
    },
  );

  it('TEC: falla al crear la app si la carpeta no tiene index.html', () => {
    expect(() =>
      crearApp({
        ...sinSesion,
        verificadorBd: VerificadorBaseDatosFalso.disponible(),
        dirEstaticos: join(raiz, 'no-existe'),
      }),
    ).toThrow('index.html');
  });

  it('TEC: sin carpeta de estáticos, / responde 404', async () => {
    const respuesta = await appDisponible().request('/');

    expect(respuesta.status).toBe(404);
  });
});

describe('cabeceras de seguridad (docs/06-seguridad-rbac.md §8.5)', () => {
  const cabeceras = {
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cache-Control': 'no-store',
  };

  it.each([
    ['200', appDisponible, '/api/v1/salud', 200],
    ['503', appCaida, '/api/v1/salud', 503],
    ['401', appDisponible, '/api/v1/no-existe', 401],
    ['404', appConSesion, '/api/v1/no-existe', 404],
  ])('TEC: la respuesta %s las incluye', async (_, crear, ruta, estado) => {
    const respuesta = await crear().request(ruta);

    expect(respuesta.status).toBe(estado);
    for (const [nombre, valor] of Object.entries(cabeceras)) {
      expect(respuesta.headers.get(nombre), nombre).toBe(valor);
    }
  });

  it('TEC: no envía Strict-Transport-Security por HTTP', async () => {
    const respuesta = await appDisponible().request('/api/v1/salud');

    expect(respuesta.headers.get('Strict-Transport-Security')).toBeNull();
  });

  it.each([
    ['directo', 'https://sgd.test/api/v1/salud', {}],
    ['detrás del proxy', '/api/v1/salud', { 'X-Forwarded-Proto': 'https' }],
  ])('TEC: envía Strict-Transport-Security con HTTPS %s', async (_, url, headers) => {
    const respuesta = await appDisponible().request(url, { headers });

    expect(respuesta.headers.get('Strict-Transport-Security')).toBe(
      'max-age=31536000; includeSubDomains',
    );
  });
});
