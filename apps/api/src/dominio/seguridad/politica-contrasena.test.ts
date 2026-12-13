import { describe, expect, it } from 'vitest';
import { motivoDeRechazo } from './politica-contrasena.js';

const datos = { email: 'ana.perez@sgd.test', nombreCompleto: 'Ana María Pérez' };

describe('motivoDeRechazo (docs/06 §2.4)', () => {
  it('BR-64: acepta una contraseña larga y sin datos personales', () => {
    expect(motivoDeRechazo('caballo-grapa-nube-77', datos)).toBeNull();
  });

  it('BR-64: rechaza menos de 12 y más de 128 caracteres', () => {
    expect(motivoDeRechazo('corta-1', datos)).toMatch(/al menos 12/);
    expect(motivoDeRechazo('x'.repeat(129), datos)).toMatch(/128/);
  });

  it('BR-64: rechaza contraseñas comunes aunque cambien mayúsculas o separadores', () => {
    expect(motivoDeRechazo('Password-1234', datos)).toMatch(/común/);
    expect(motivoDeRechazo('111111111111', datos)).toMatch(/común/);
    expect(motivoDeRechazo('zzzzzzzzzzzzzz', datos)).toMatch(/común/);
  });

  it('BR-64: rechaza las que contienen el correo o el nombre, sin tildes ni mayúsculas', () => {
    expect(motivoDeRechazo('mi-ANA.perez-2026!', datos)).toMatch(/correo|nombre/);
    expect(motivoDeRechazo('clave-de-maría-77x', datos)).toMatch(/nombre/);
    // Fragmentos de menos de 4 letras no cuentan.
    expect(
      motivoDeRechazo('ana-caballo-grapa-9', { email: 'ana@sgd.test', nombreCompleto: 'Ana' }),
    ).toBeNull();
  });
});
