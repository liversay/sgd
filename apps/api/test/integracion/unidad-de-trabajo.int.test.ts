import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import type {
  ContextoAuditoria,
  EventoNuevo,
  Transaccion,
} from '../../src/aplicacion/bitacora/puertos.js';
import { CANDADO_BITACORA, crearBitacoraPg } from '../../src/infraestructura/db/bitacora-pg.js';
import { crearConexion } from '../../src/infraestructura/db/conexion.js';
import {
  crearUnidadDeTrabajo,
  ejecutorDe,
} from '../../src/infraestructura/db/unidad-de-trabajo.js';
import { RelojSistema } from '../../src/infraestructura/reloj-sistema.js';
import { consultar, crearBaseDeWorker, proxyQueSeCuelga, urlDe } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
const conexiones: ReturnType<typeof crearConexion>[] = [];
const proxies: Awaited<ReturnType<typeof proxyQueSeCuelga>>[] = [];
const bitacora = crearBitacoraPg(new RelojSistema());
const contexto: ContextoAuditoria = { ip: null, userAgent: null, requestId: null };

function conectar(url = base.urlApp) {
  const conexion = crearConexion(url);
  conexiones.push(conexion);
  return { pool: conexion.$client, unidad: crearUnidadDeTrabajo(conexion.$client) };
}

function eventoDe(id: string, cambio: Partial<EventoNuevo> = {}): EventoNuevo {
  return { usuarioId: null, accion: 'usuario.crear', entidad: 'usuario', entidadId: id, ...cambio };
}

/** Un cambio cualquiera hecho con el cliente Drizzle de la transacción. */
async function crearUser(tx: Transaccion, id: string) {
  await ejecutorDe(tx).execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${id}, 'Ana', ${`${id}@sgd.test`})`,
  );
}

async function existen(id: string) {
  const [fila] = await consultar(
    base.urlApp,
    `SELECT (SELECT count(*)::int FROM "user" WHERE id = '${id}') AS usuarios,
            (SELECT count(*)::int FROM bitacora WHERE entidad_id = '${id}') AS eventos`,
  );
  return fila;
}

beforeAll(async () => {
  base = await crearBaseDeWorker();
});

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  await Promise.all(proxies.splice(0).map((proxy) => proxy.cerrar()));
  await Promise.all(conexiones.splice(0).map((conexion) => conexion.$client.end()));
  vi.restoreAllMocks();
});

describe('unidad de trabajo con PostgreSQL (BR-70)', () => {
  it('BR-70: un cambio y su evento se confirman juntos', async () => {
    const { unidad } = conectar();
    const id = randomUUID();

    const resultado = await unidad.ejecutar(async (tx) => {
      await crearUser(tx, id);
      await bitacora.registrar(tx, eventoDe(id), contexto);
      return 'hecho';
    });

    expect(resultado).toBe('hecho');
    expect(await existen(id)).toEqual({ usuarios: 1, eventos: 1 });
  });

  it('BR-70: si registrar falla, no queda ni el cambio ni el evento', async () => {
    const { unidad } = conectar();
    const id = randomUUID();

    const trabajo = unidad.ejecutar(async (tx) => {
      await crearUser(tx, id);
      // `accion` es varchar(50): la inserción del evento falla.
      await bitacora.registrar(tx, eventoDe(id, { accion: 'x'.repeat(51) }), contexto);
    });

    await expect(trabajo).rejects.toThrow();
    expect(await existen(id)).toEqual({ usuarios: 0, eventos: 0 });
  });

  it('BR-70: si el trabajo lanza después de registrar, no queda nada y se propaga el mismo error', async () => {
    const { unidad, pool } = conectar();
    const id = randomUUID();
    const error = new Error('falla el cambio');

    const trabajo = unidad.ejecutar(async (tx) => {
      await crearUser(tx, id);
      await bitacora.registrar(tx, eventoDe(id), contexto);
      throw error;
    });

    await expect(trabajo).rejects.toBe(error);
    expect(await existen(id)).toEqual({ usuarios: 0, eventos: 0 });
    // Un error de la aplicación no rompe la conexión: vuelve al pool.
    expect(pool.totalCount).toBe(1);
    expect(pool.idleCount).toBe(1);
  });

  it('BR-70: no se puede usar una transacción ya terminada', async () => {
    const { unidad } = conectar();
    let guardada: Transaccion | undefined;
    await unidad.ejecutar((tx) => {
      guardada = tx;
      return Promise.resolve();
    });

    expect(() => ejecutorDe(guardada!)).toThrow('transacción');
    await expect(bitacora.registrar(guardada!, eventoDe('x'), contexto)).rejects.toThrow(
      'transacción',
    );
    expect(() => ejecutorDe({} as Transaccion)).toThrow('transacción');
  });

  it('BR-70: un registrar que sigue en curso cuando la transacción se deshace no escribe fuera de ella', async () => {
    const { unidad } = conectar();
    const id = randomUUID();
    const error = new Error('falla en paralelo');
    let pendiente: Promise<void> | undefined;

    const trabajo = unidad.ejecutar(async (tx) => {
      await crearUser(tx, id);
      pendiente = bitacora.registrar(tx, eventoDe(id), contexto);
      await Promise.all([pendiente, Promise.reject(error)]);
    });

    await expect(trabajo).rejects.toBe(error);
    await expect(pendiente).rejects.toThrow();
    expect(await existen(id)).toEqual({ usuarios: 0, eventos: 0 });
  });

  it('BR-70: un ejecutor guardado no sirve después del COMMIT', async () => {
    const { unidad } = conectar();
    const id = randomUUID();
    let guardado: ReturnType<typeof ejecutorDe> | undefined;
    await unidad.ejecutar((tx) => {
      guardado = ejecutorDe(tx);
      return Promise.resolve();
    });

    await expect(
      guardado!.execute(
        sql`INSERT INTO "user" (id, name, email) VALUES (${id}, 'Ana', ${`${id}@sgd.test`})`,
      ),
    ).rejects.toMatchObject({ cause: { message: 'La transacción no está abierta' } });
    expect(await existen(id)).toEqual({ usuarios: 0, eventos: 0 });
  });

  it('BR-70: el tipo del ejecutor no ofrece transaction', () => {
    expectTypeOf<ReturnType<typeof ejecutorDe>>().not.toHaveProperty('transaction');
  });

  it('BR-70: el ejecutor no abre transacciones anidadas que confirmarían la exterior', async () => {
    const { unidad } = conectar();
    const id = randomUUID();
    const error = new Error('falla después');

    const trabajo = unidad.ejecutar(async (tx) => {
      await crearUser(tx, id);
      const ejecutor = ejecutorDe(tx) as unknown as { transaction: (f: () => unknown) => unknown };
      await expect(
        Promise.resolve().then(() => ejecutor.transaction(async () => {})),
      ).rejects.toThrow(/No se anidan transacciones/);
      throw error;
    });

    await expect(trabajo).rejects.toBe(error);
    expect(await existen(id)).toEqual({ usuarios: 0, eventos: 0 });
  });

  it('TEC: la transacción es READ COMMITTED y la conexión lleva los límites del servidor', async () => {
    const { unidad } = conectar();

    const valores = await unidad.ejecutar(async (tx) => {
      const { rows } = await ejecutorDe(tx).execute(
        sql`SELECT current_setting('transaction_isolation') AS aislamiento,
                   current_setting('statement_timeout') AS sentencia,
                   current_setting('lock_timeout') AS candado,
                   current_setting('idle_in_transaction_session_timeout') AS inactiva`,
      );
      return rows[0];
    });

    expect(valores).toEqual({
      aislamiento: 'read committed',
      sentencia: '2s',
      candado: '2s',
      inactiva: '3s',
    });
  });
});

describe('unidad de trabajo ante fallos de la base', () => {
  it('TEC: con el candado de la bitácora tomado, falla antes de 2,5 s y el pool sigue sirviendo', async () => {
    const { unidad } = conectar();
    const otra = new pg.Client({ connectionString: base.urlOwner });
    await otra.connect();
    try {
      await otra.query('BEGIN');
      await otra.query('SELECT pg_advisory_xact_lock($1)', [CANDADO_BITACORA]);

      const inicio = performance.now();
      await expect(
        unidad.ejecutar((tx) => bitacora.registrar(tx, eventoDe(randomUUID()), contexto)),
      ).rejects.toThrow();
      expect(performance.now() - inicio).toBeLessThan(2500);

      await otra.query('ROLLBACK');
    } finally {
      await otra.end();
    }

    const id = randomUUID();
    await unidad.ejecutar((tx) => bitacora.registrar(tx, eventoDe(id), contexto));
    expect(await existen(id)).toEqual({ usuarios: 0, eventos: 1 });
  });

  it('TEC: una conexión cortada a mitad de la transacción no vuelve al pool', async () => {
    const { unidad, pool } = conectar();
    const id = randomUUID();

    const trabajo = unidad.ejecutar(async (tx) => {
      await crearUser(tx, id);
      await consultar(
        urlDe('postgres'),
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
         WHERE datname = '${base.nombre}' AND usename = 'sgd_app' AND state = 'idle in transaction'`,
      );
      await bitacora.registrar(tx, eventoDe(id), contexto);
    });

    await expect(trabajo).rejects.toThrow();
    expect(pool.totalCount).toBe(0);
    expect(await existen(id)).toEqual({ usuarios: 0, eventos: 0 });

    await expect(unidad.ejecutar(() => Promise.resolve('sana'))).resolves.toBe('sana');
  });

  it('TEC: si la base se cuelga a mitad, falla a tiempo y la conexión no vuelve al pool', async () => {
    const proxy = await proxyQueSeCuelga(base.urlApp);
    proxies.push(proxy);
    const { unidad, pool } = conectar(proxy.url);
    const error = new Error('nunca se llega');

    const inicio = performance.now();
    const trabajo = unidad.ejecutar(async (tx) => {
      await crearUser(tx, randomUUID());
      proxy.colgar();
      await bitacora.registrar(tx, eventoDe(randomUUID()), contexto);
      throw error;
    });

    await expect(trabajo).rejects.toThrow();
    // Solo espera el límite de la consulta colgada, no otro más por el ROLLBACK.
    expect(performance.now() - inicio).toBeLessThan(4000);
    expect(pool.totalCount).toBe(0);

    proxy.reanudar();
    await expect(unidad.ejecutar(() => Promise.resolve('sana'))).resolves.toBe('sana');
  });
});
