import type { ServicioFlujos } from '../../src/aplicacion/flujos/servicio-flujos.js';
import type { ServicioNotificaciones } from '../../src/aplicacion/notificaciones/servicio-notificaciones.js';
import type { ServicioAuditoria } from '../../src/aplicacion/auditoria/servicio-auditoria.js';
import type { ServicioExpedientes } from '../../src/aplicacion/expedientes/servicio-expedientes.js';
import type { ServicioSig } from '../../src/aplicacion/sig/servicio-sig.js';
import type { ServicioConsulta } from '../../src/aplicacion/tramitacion/servicio-consulta.js';
import type { ServicioSeguimiento } from '../../src/aplicacion/tramitacion/servicio-seguimiento.js';
import type { ServicioTramitacion } from '../../src/aplicacion/tramitacion/servicio-tramitacion.js';
import type { ServicioDocumentos } from '../../src/aplicacion/documentos/servicio-documentos.js';
import type { ServicioExtraccion } from '../../src/aplicacion/extraccion/servicio-extraccion.js';
import type { ServicioUsuarios } from '../../src/aplicacion/usuarios/servicio-usuarios.js';
import type { ServicioCatalogos } from '../../src/aplicacion/catalogos/servicio-catalogos.js';
import type { ServicioConfiguracion } from '../../src/aplicacion/configuracion/servicio-configuracion.js';
import type { ServicioTipos } from '../../src/aplicacion/tipos/servicio-tipos.js';
import type { ServicioSeguridad } from '../../src/aplicacion/seguridad/servicio-seguridad.js';
import { respuestaErrorSchema, respuestaSaludSchema } from '@sgd/shared';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearConexion } from '../../src/infraestructura/db/conexion.js';
import { VerificadorBaseDatosPg } from '../../src/infraestructura/db/verificador-base-datos-pg.js';
import { crearApp } from '../../src/presentacion/app.js';
import { authSinBase } from '../falsos/auth-sin-base.js';
import { BitacoraEnMemoria } from '../falsos/bitacora-en-memoria.js';
import { RepositorioPermisosEnMemoria } from '../falsos/repositorio-permisos-en-memoria.js';
import { RepositorioPerfilesEnMemoria } from '../falsos/repositorio-perfiles-en-memoria.js';
import {
  consultar,
  crearBaseDeWorker,
  proxyQueSeCuelga,
  servidorMudo,
  urlDe,
  urlPuertoCerrado,
} from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
const bitacora = new BitacoraEnMemoria();
// La salud es pública: no importan la sesión, los perfiles ni los orígenes.
const deSesion = {
  auth: authSinBase(),
  auditoria: { unidadDeTrabajo: bitacora, bitacora },
  perfiles: new RepositorioPerfilesEnMemoria(),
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
  origenesConfiables: [],
};
const conexiones: ReturnType<typeof crearConexion>[] = [];
const proxies: Awaited<ReturnType<typeof proxyQueSeCuelga>>[] = [];

function conectar(url: string) {
  const conexion = crearConexion(url);
  conexiones.push(conexion);
  return new VerificadorBaseDatosPg(conexion);
}

beforeAll(async () => {
  base = await crearBaseDeWorker();
});

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  // Antes que los pools: con una consulta colgada, `end()` no terminaría.
  await Promise.all(proxies.splice(0).map((proxy) => proxy.cerrar()));
  await Promise.all(conexiones.splice(0).map((conexion) => conexion.$client.end()));
  vi.restoreAllMocks();
});

describe('GET /api/v1/salud con PostgreSQL', () => {
  it('CA-INF-01: responde 200 si la base de datos contesta', async () => {
    const app = crearApp({ ...deSesion, verificadorBd: conectar(base.urlApp) });

    const respuesta = await app.request('/api/v1/salud');

    expect(respuesta.status).toBe(200);
    expect(respuestaSaludSchema.parse(await respuesta.json())).toEqual({
      datos: { estado: 'ok', baseDatos: 'ok' },
    });
  });

  it('CA-INF-01: responde 503 sin detalles si no hay nadie en el puerto', async () => {
    const app = crearApp({ ...deSesion, verificadorBd: conectar(await urlPuertoCerrado()) });

    const respuesta = await app.request('/api/v1/salud');
    const texto = await respuesta.text();

    expect(respuesta.status).toBe(503);
    expect(respuestaErrorSchema.parse(JSON.parse(texto)).error.codigo).toBe(
      'SERVICIO_NO_DISPONIBLE',
    );
    expect(texto).not.toMatch(/ECONNREFUSED|127\.0\.0\.1|sgd_app|clave-secreta|select/i);
    expect(console.error).toHaveBeenCalled();
  });
});

describe('conexión con PostgreSQL', () => {
  it('CA-INF-01: deja de esperar a un servidor que no contesta', { timeout: 4000 }, async () => {
    const mudo = await servidorMudo();

    await expect(conectar(mudo.url).verificar()).rejects.toThrow();
    await mudo.cerrar();
  });

  it('CA-INF-01: si la base se cuelga con la conexión abierta, no agota el pool', async () => {
    const proxy = await proxyQueSeCuelga(base.urlApp);
    proxies.push(proxy);
    const verificador = conectar(proxy.url);
    const pool = conexiones.at(-1)!.$client;
    await verificador.verificar();
    expect(pool.totalCount).toBe(1);

    proxy.colgar();
    // Más verificaciones que conexiones admite el pool (10).
    const sondas = await Promise.allSettled(
      Array.from({ length: 15 }, () => verificador.verificar()),
    );

    expect(sondas.filter((sonda) => sonda.status === 'rejected')).toHaveLength(15);
    expect(pool.waitingCount).toBe(0);
    expect(pool.totalCount).toBe(0);

    // La conexión colgada no volvió al pool: la siguiente verificación abre una sana.
    proxy.reanudar();
    await expect(verificador.verificar()).resolves.toBeUndefined();
    expect(pool.totalCount).toBe(1);
  });

  it('CA-INF-01: sobrevive a que el servidor cierre una conexión en reposo', async () => {
    const verificador = conectar(base.urlApp);
    await verificador.verificar();

    await consultar(
      urlDe('postgres'),
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = '${base.nombre}' AND usename = 'sgd_app'`,
    );

    // Solo el mensaje: pg adjunta al error el cliente, con sus datos de conexión.
    await vi.waitFor(() =>
      expect(console.error).toHaveBeenCalledWith(
        'Se perdió una conexión con PostgreSQL:',
        'terminating connection due to administrator command',
      ),
    );
    await expect(verificador.verificar()).resolves.toBeUndefined();
  });
});
