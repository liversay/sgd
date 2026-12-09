import { describe, expect, it } from 'vitest';
import { quitarTokens } from './auth.js';

describe('quitarTokens', () => {
  it('TEC: quita `token` en cualquier nivel, también dentro de arreglos', () => {
    const cuerpo = {
      token: 'a',
      redirect: false,
      session: { token: 'b', id: 's1' },
      sesiones: [{ token: 'c', id: 's2' }, [{ token: 'd' }]],
      user: { email: 'ana@sgd.test' },
    };

    expect(quitarTokens(cuerpo)).toEqual({
      redirect: false,
      session: { id: 's1' },
      sesiones: [{ id: 's2' }, [{}]],
      user: { email: 'ana@sgd.test' },
    });
  });

  it.each([null, 3, 'texto', true])('TEC: deja igual un valor que no es objeto (%j)', (valor) => {
    expect(quitarTokens(valor)).toBe(valor);
  });
});
