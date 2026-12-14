import { describe, expect, it } from 'vitest';
import type { Transaccion } from './bitacora/puertos.js';
import { exigirVersion, type Versiones } from './concurrencia.js';
import { ErrorEdicionConcurrente } from './errores.js';

const tx = {} as Transaccion;
const guardada = new Date('2026-12-14T15:00:00.123Z');
const versiones = (actual: Date | null): Versiones & { bloqueos: string[] } => {
  const bloqueos: string[] = [];
  return {
    bloqueos,
    bloquear: async (_tx, recurso, id) => {
      bloqueos.push(`${recurso}:${id}`);
      return actual;
    },
    tocar: async () => undefined,
  };
};

describe('TEC: exigirVersion (docs/05 §1)', () => {
  it('con la misma versión bloquea la fila y deja seguir', async () => {
    const v = versiones(guardada);
    await exigirVersion(v, tx, 'area', 'a1', new Date(guardada.getTime()));
    expect(v.bloqueos).toEqual(['area:a1']);
  });

  it('con otra versión responde edición concurrente', async () => {
    await expect(
      exigirVersion(versiones(guardada), tx, 'area', 'a1', new Date(guardada.getTime() - 1)),
    ).rejects.toBeInstanceOf(ErrorEdicionConcurrente);
  });

  it('si el recurso no existe no falla: el servicio responde 404 después', async () => {
    await expect(
      exigirVersion(versiones(null), tx, 'area', 'a1', new Date(1)),
    ).resolves.toBeUndefined();
  });

  it('sin versión esperada no comprueba ni bloquea', async () => {
    const v = versiones(guardada);
    await exigirVersion(v, tx, 'area', 'a1', undefined);
    await exigirVersion(undefined, tx, 'area', 'a1', undefined);
    expect(v.bloqueos).toEqual([]);
  });

  it('pedir una versión sin el puerto es un error de programación, no un pase libre', async () => {
    await expect(exigirVersion(undefined, tx, 'area', 'a1', guardada)).rejects.toThrow(
      'Falta el puerto de versiones',
    );
  });
});
