import { describe, expect, it } from 'vitest';
import { uuidV7 } from './uuid-v7.js';

describe('uuidV7', () => {
  it('TEC: tiene el formato de un UUID, versión 7 y variante RFC 4122', () => {
    expect(uuidV7()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('TEC: ids consecutivos quedan ordenados por tiempo', () => {
    const ids = Array.from({ length: 50 }, () => uuidV7());
    expect([...ids].sort()).toEqual(ids);
  });

  it('TEC: no repite ids', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => uuidV7()));
    expect(ids.size).toBe(1000);
  });

  it('TEC: los primeros 48 bits son la hora actual en milisegundos', () => {
    const antes = Date.now();
    const id = uuidV7();
    const marca = Number.parseInt(id.replace('-', '').slice(0, 12), 16);
    expect(marca).toBeGreaterThanOrEqual(antes);
    expect(marca).toBeLessThanOrEqual(Date.now());
  });
});
