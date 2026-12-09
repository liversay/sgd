import { describe, expect, it } from 'vitest';
import { VerificadorBaseDatosFalso } from '../../../test/falsos/verificador-base-datos-falso.js';
import { comprobarSalud } from './comprobar-salud.js';

describe('comprobarSalud', () => {
  it('CA-INF-01: devuelve true si la base de datos responde', async () => {
    const verificador = VerificadorBaseDatosFalso.disponible();

    await expect(comprobarSalud(verificador, { tiempoMaximoMs: 20 })).resolves.toBe(true);
  });

  it('CA-INF-01: devuelve false si la verificación rechaza', async () => {
    const verificador = VerificadorBaseDatosFalso.caida();

    await expect(comprobarSalud(verificador, { tiempoMaximoMs: 20 })).resolves.toBe(false);
  });

  it('CA-INF-01: devuelve false si la base no contesta dentro del tiempo máximo', async () => {
    const verificador = VerificadorBaseDatosFalso.colgada();

    await expect(comprobarSalud(verificador, { tiempoMaximoMs: 20 })).resolves.toBe(false);
  });
});
