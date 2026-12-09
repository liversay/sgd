import { respuestaErrorSchema, respuestaSaludSchema } from '@sgd/shared';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearConexion } from '../../src/infraestructura/db/conexion.js';
import { VerificadorBaseDatosPg } from '../../src/infraestructura/db/verificador-base-datos-pg.js';
import { crearApp } from '../../src/presentacion/app.js';
import { consultar, crearBaseDeWorker, servidorMudo, urlDe, urlPuertoCerrado } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
const conexiones: ReturnType<typeof crearConexion>[] = [];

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
  await Promise.all(conexiones.splice(0).map((conexion) => conexion.$client.end()));
  vi.restoreAllMocks();
});

describe('GET /api/v1/salud con PostgreSQL', () => {
  it('CA-INF-01: responde 200 si la base de datos contesta', async () => {
    const app = crearApp({ verificadorBd: conectar(base.urlApp) });

    const respuesta = await app.request('/api/v1/salud');

    expect(respuesta.status).toBe(200);
    expect(respuestaSaludSchema.parse(await respuesta.json())).toEqual({
      datos: { estado: 'ok', baseDatos: 'ok' },
    });
  });

  it('CA-INF-01: responde 503 sin detalles si no hay nadie en el puerto', async () => {
    const app = crearApp({ verificadorBd: conectar(await urlPuertoCerrado()) });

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
  it('CA-INF-01: deja de esperar a un servidor que no contesta', async () => {
    const mudo = await servidorMudo();

    await expect(conectar(mudo.url).verificar()).rejects.toThrow();
    await mudo.cerrar();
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
