import { describe, expect, it } from 'vitest';
import { ParametrosEnMemoria } from '../../../test/falsos/parametros-en-memoria.js';
import { ParametrosPorDefecto } from '../../infraestructura/parametros-por-defecto.js';
import type { EstadoCuenta, Parametros } from './puertos.js';
import { estaBloqueada, trasFalloDeInicio, trasInicioCorrecto } from './politica-bloqueo.js';

const hora = (hhmm: string) => new Date(`2026-12-14T${hhmm}:00Z`);

async function fallar(estado: EstadoCuenta, veces: number, ahora: Date, parametros: Parametros) {
  const params = {
    maxIntentos: await parametros.loginMaxIntentos(),
    bloqueoMinutos: await parametros.loginBloqueoMinutos(),
  };
  let actual = estado;
  let seBloqueo = false;
  for (let i = 0; i < veces; i++) {
    ({ estado: actual, seBloqueo } = trasFalloDeInicio(actual, ahora, params));
  }
  return { estado: actual, seBloqueo };
}

describe('política de bloqueo', () => {
  const limpio = trasInicioCorrecto();

  it('BR-64: cinco fallos bloquean la cuenta 15 minutos (10:00 a 10:15)', async () => {
    const { estado, seBloqueo } = await fallar(
      limpio,
      5,
      hora('10:00'),
      new ParametrosPorDefecto(),
    );

    expect(seBloqueo).toBe(true);
    expect(estado.bloqueadoHasta).toEqual(hora('10:15'));
  });

  it('BR-64: cuatro fallos no bloquean', async () => {
    const { estado, seBloqueo } = await fallar(
      limpio,
      4,
      hora('10:00'),
      new ParametrosPorDefecto(),
    );

    expect(seBloqueo).toBe(false);
    expect(estado).toEqual({ intentosFallidos: 4, bloqueadoHasta: null });
  });

  it('BR-64: a las 10:10 sigue bloqueada y a las 10:16 ya no', async () => {
    const { estado } = await fallar(limpio, 5, hora('10:00'), new ParametrosPorDefecto());

    expect(estaBloqueada(estado, hora('10:10'))).toBe(true);
    expect(estaBloqueada(estado, hora('10:16'))).toBe(false);
  });

  it('BR-64: una cuenta sin bloqueo no está bloqueada', () => {
    expect(estaBloqueada(limpio, hora('10:00'))).toBe(false);
  });

  it('BR-64: un acceso correcto tras 4 fallos reinicia el contador y otros 4 fallos no bloquean', async () => {
    const tras4 = await fallar(limpio, 4, hora('10:00'), new ParametrosPorDefecto());
    expect(tras4.estado.intentosFallidos).toBe(4);

    const reiniciado = trasInicioCorrecto();
    expect(reiniciado).toEqual({ intentosFallidos: 0, bloqueadoHasta: null });

    const otros4 = await fallar(reiniciado, 4, hora('10:05'), new ParametrosPorDefecto());
    expect(otros4.seBloqueo).toBe(false);
    expect(otros4.estado.bloqueadoHasta).toBeNull();
  });

  it('BR-64: con el bloqueo vencido, el primer fallo empieza el conteo desde 1 sin bloquear', async () => {
    const { estado } = await fallar(limpio, 5, hora('10:00'), new ParametrosPorDefecto());

    const { estado: nuevo, seBloqueo } = await fallar(
      estado,
      1,
      hora('10:16'),
      new ParametrosPorDefecto(),
    );

    expect(seBloqueo).toBe(false);
    expect(nuevo).toEqual({ intentosFallidos: 1, bloqueadoHasta: null });
  });

  it('BR-64: un fallo con el bloqueo vigente no mueve bloqueadoHasta', async () => {
    const { estado } = await fallar(limpio, 5, hora('10:00'), new ParametrosPorDefecto());

    const { estado: tras, seBloqueo } = await fallar(
      estado,
      1,
      hora('10:10'),
      new ParametrosPorDefecto(),
    );

    expect(seBloqueo).toBe(false);
    expect(tras.bloqueadoHasta).toEqual(hora('10:15'));
  });

  it('BR-90: respeta maxIntentos 3 y bloqueoMinutos 30 leídos del puerto Parametros', async () => {
    const parametros = new ParametrosEnMemoria({ loginMaxIntentos: 3, loginBloqueoMinutos: 30 });

    const dos = await fallar(limpio, 2, hora('10:00'), parametros);
    expect(dos.seBloqueo).toBe(false);

    const tres = await fallar(limpio, 3, hora('10:00'), parametros);
    expect(tres.seBloqueo).toBe(true);
    expect(tres.estado.bloqueadoHasta).toEqual(hora('10:30'));
  });

  it('BR-90: los parámetros por defecto son 5 intentos y 15 minutos', async () => {
    const parametros = new ParametrosPorDefecto();

    await expect(parametros.loginMaxIntentos()).resolves.toBe(5);
    await expect(parametros.loginBloqueoMinutos()).resolves.toBe(15);
  });
});
