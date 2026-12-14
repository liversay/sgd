import { describe, expect, it } from 'vitest';
import { crearMonitorProcesos, type EscribirRegistro } from './procesos.js';

const MINUTO = 60_000;

function preparar() {
  let ahora = new Date('2026-12-14T15:00:00.000Z');
  const lineas: Parameters<EscribirRegistro>[] = [];
  let n = 0;
  const monitor = crearMonitorProcesos({
    reloj: { ahora: () => ahora },
    nuevoId: () => `ej-${++n}`,
    escribir: (...l) => lineas.push(l),
  });
  const avanzar = (ms: number) => {
    ahora = new Date(ahora.getTime() + ms);
  };
  return { monitor, lineas, avanzar };
}

describe('monitor de procesos automáticos', () => {
  it('TEC: un proceso registrado empieza SIN_EJECUTAR', () => {
    const { monitor } = preparar();
    monitor.registrar('plazos', 15 * MINUTO);
    expect(monitor.estado()).toMatchObject([
      { nombre: 'plazos', situacion: 'SIN_EJECUTAR', ejecuciones: 0, fallos: 0 },
    ]);
  });

  it('TEC: una ejecución que sale bien queda OK y deja su resumen en el log', async () => {
    const { monitor, lineas, avanzar } = preparar();
    monitor.registrar('plazos', 15 * MINUTO);
    const r = await monitor.ejecutar(
      'plazos',
      () => {
        avanzar(1200);
        return Promise.resolve({ revisados: 7 });
      },
      (x) => ({ revisados: x.revisados }),
    );
    expect(r).toEqual({ revisados: 7 });
    expect(monitor.estado()[0]).toMatchObject({
      situacion: 'OK',
      ultimaDuracionMs: 1200,
      ejecuciones: 1,
    });
    expect(lineas).toEqual([
      [
        'info',
        'Proceso plazos terminado',
        { proceso: 'plazos', ejecucionId: 'ej-1', duracionMs: 1200, revisados: 7 },
      ],
    ]);
  });

  it('TEC: si el resumen es null no escribe nada', async () => {
    const { monitor, lineas } = preparar();
    monitor.registrar('sello', MINUTO);
    await monitor.ejecutar(
      'sello',
      () => Promise.resolve(null),
      () => null,
    );
    expect(lineas).toEqual([]);
    expect(monitor.estado()[0]?.situacion).toBe('OK');
  });

  it('TEC: un fallo no lanza, queda FALLANDO con su mensaje y va al log con el error', async () => {
    const { monitor, lineas } = preparar();
    monitor.registrar('sello', MINUTO);
    const error = new Error('lock_timeout');
    expect(await monitor.ejecutar('sello', () => Promise.reject(error))).toBeUndefined();
    expect(monitor.estado()[0]).toMatchObject({
      situacion: 'FALLANDO',
      ultimoError: 'lock_timeout',
      fallos: 1,
    });
    expect(lineas[0]?.[0]).toBe('error');
    expect(lineas[0]?.[2]).toMatchObject({ proceso: 'sello', ejecucionId: 'ej-1', error });
  });

  it('TEC: tras un fallo, una ejecución correcta vuelve a OK', async () => {
    const { monitor, avanzar } = preparar();
    monitor.registrar('sello', MINUTO);
    await monitor.ejecutar('sello', () => Promise.reject(new Error('x')));
    avanzar(MINUTO);
    await monitor.ejecutar('sello', () => Promise.resolve(1));
    expect(monitor.estado()[0]).toMatchObject({ situacion: 'OK', fallos: 1, ejecuciones: 2 });
  });

  it('TEC: queda ATRASADO si el último éxito es más viejo que dos intervalos', async () => {
    const { monitor, avanzar } = preparar();
    monitor.registrar('plazos', 15 * MINUTO);
    await monitor.ejecutar('plazos', () => Promise.resolve(1));
    avanzar(30 * MINUTO);
    expect(monitor.estado()[0]?.situacion).toBe('OK');
    avanzar(1);
    expect(monitor.estado()[0]?.situacion).toBe('ATRASADO');
  });

  it('TEC: volver a registrar cambia el intervalo y conserva la historia', async () => {
    const { monitor } = preparar();
    monitor.registrar('plazos', 15 * MINUTO);
    await monitor.ejecutar('plazos', () => Promise.resolve(1));
    monitor.registrar('plazos', 5 * MINUTO);
    expect(monitor.estado()[0]).toMatchObject({ intervaloMs: 5 * MINUTO, ejecuciones: 1 });
  });

  it('TEC: ejecutar un proceso no registrado es un error de programación', async () => {
    const { monitor } = preparar();
    await expect(monitor.ejecutar('plazos', () => Promise.resolve(1))).rejects.toThrow(
      'no registrado',
    );
  });
});
