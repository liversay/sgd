import { describe, expect, it } from 'vitest';
import { RelojSistema } from './reloj-sistema.js';

describe('RelojSistema', () => {
  it('TEC: devuelve la hora actual del sistema', () => {
    const antes = Date.now();
    const ahora = new RelojSistema().ahora().getTime();
    const despues = Date.now();

    expect(ahora).toBeGreaterThanOrEqual(antes);
    expect(ahora).toBeLessThanOrEqual(despues);
  });
});
