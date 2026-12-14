import { describe, expect, it } from 'vitest';
import { crearLimitador } from './limite-usuario.js';

describe('crearLimitador (docs/06 §8.4)', () => {
  it('TEC: deja pasar hasta el límite y luego dice cuántos segundos esperar', () => {
    let t = 0;
    const l = crearLimitador({ limite: 2, ventanaMs: 60_000, ahora: () => t });
    expect(l.consumir('ana')).toBeNull();
    t = 10_000;
    expect(l.consumir('ana')).toBeNull();
    t = 15_000;
    expect(l.consumir('ana')).toBe(45);
    // Cada usuario tiene su propio límite.
    expect(l.consumir('luis')).toBeNull();
  });

  it('TEC: la ventana se desliza: al salir la petición más antigua vuelve a haber lugar', () => {
    let t = 0;
    const l = crearLimitador({ limite: 1, ventanaMs: 60_000, ahora: () => t });
    expect(l.consumir('ana')).toBeNull();
    t = 59_999;
    expect(l.consumir('ana')).toBe(1);
    t = 60_000;
    expect(l.consumir('ana')).toBeNull();
  });
});
