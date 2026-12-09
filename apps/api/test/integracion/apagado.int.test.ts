import { connect, createServer, type AddressInfo } from 'node:net';
import { setTimeout as esperar } from 'node:timers/promises';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { consultar, crearBaseDeWorker, proxyQueSeCuelga, stubEnvAuth, urlDe } from './entorno.js';

const senales = ['SIGTERM', 'SIGINT'] as const;
type Senal = (typeof senales)[number];

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let previos: Map<Senal, NodeJS.SignalsListener[]>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
});

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  previos = new Map(senales.map((senal) => [senal, process.listeners(senal)]));
});

afterEach(() => {
  for (const senal of senales) {
    for (const manejador of nuevos(senal)) process.removeListener(senal, manejador);
  }
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const nuevos = (senal: Senal) =>
  process.listeners(senal).filter((manejador) => !previos.get(senal)!.includes(manejador));

async function puertoLibre(): Promise<number> {
  const servidor = createServer();
  await new Promise<void>((listo) => servidor.listen(0, listo));
  const { port } = servidor.address() as AddressInfo;
  await new Promise((listo) => servidor.close(listo));
  return port;
}

/** Arranca `main` en este proceso y espera a que escuche. */
async function arrancar(databaseUrl = base.urlApp) {
  const puerto = await puertoLibre();
  vi.stubEnv('DATABASE_URL', databaseUrl);
  vi.stubEnv('PORT', String(puerto));
  vi.stubEnv('DIR_ESTATICOS', '');
  stubEnvAuth(vi.stubEnv);
  await import('../../src/main.js');
  await vi.waitFor(() =>
    expect(console.log).toHaveBeenCalledWith(`API escuchando en el puerto ${puerto}.`),
  );
  return `http://127.0.0.1:${puerto}/api/v1/salud`;
}

/** Llama solo al manejador de `main`, sin enviar la señal al proceso de Vitest. */
function enviar(senal: Senal) {
  const manejadores = nuevos(senal);
  expect(manejadores, `manejadores de ${senal}`).toHaveLength(1);
  manejadores[0]!(senal);
}

const detenida = (timeout = 2000) =>
  vi.waitFor(() => expect(console.log).toHaveBeenCalledWith('API detenida.'), { timeout });

const conexionesDeLaApi = async () => {
  const [fila] = await consultar(
    urlDe('postgres'),
    `SELECT count(*)::int AS total FROM pg_stat_activity
     WHERE datname = '${base.nombre}' AND usename = 'sgd_app'`,
  );
  return fila!.total;
};

describe('apagado de la API', () => {
  it.each(senales)('CA-INF-01: con %s cierra el servidor y el pool', async (senal) => {
    const url = await arrancar();
    expect((await fetch(url)).status).toBe(200);
    expect(await conexionesDeLaApi()).toBeGreaterThan(0);

    enviar(senal);

    await detenida();
    await expect(fetch(url)).rejects.toThrow();
    await vi.waitFor(async () => expect(await conexionesDeLaApi()).toBe(0));
  });

  it('CA-INF-01: responde la petición en curso antes de detenerse', async () => {
    const proxy = await proxyQueSeCuelga(base.urlApp);
    const url = await arrancar(proxy.url);
    proxy.colgar();
    const enCurso = fetch(url);
    await esperar(200);

    enviar('SIGTERM');

    expect((await enCurso).status).toBe(503);
    await detenida(6000);
    await proxy.cerrar();
  });

  it('CA-INF-01: no espera más de 5 s a un cliente que no termina su petición', async () => {
    const url = await arrancar();
    const cliente = connect(Number(new URL(url).port), '127.0.0.1');
    cliente.on('error', () => {});
    const cerrado = new Promise((listo) => cliente.on('close', listo));
    await new Promise((listo) => cliente.write('GET /api/v1/salud HTTP/1.1\r\n', listo));
    await esperar(200);

    enviar('SIGTERM');

    await detenida(7000);
    await cerrado;
  });
});
