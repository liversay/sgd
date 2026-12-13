import { describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { registrarCierreSesion } from './cierre-sesion.js';

const contexto = { ip: '203.0.113.7', userAgent: 'prueba', requestId: 'r1' };
const sesion = { id: 's1', usuarioId: 'u1' };

describe('registrarCierreSesion', () => {
  it('BR-70: si la sesión ya no existe, registra sesion.cerrar con el usuario como actor', async () => {
    const bitacora = new BitacoraEnMemoria();

    await registrarCierreSesion(
      { unidadDeTrabajo: bitacora, bitacora },
      contexto,
      sesion,
      async () => false,
    );

    expect(bitacora.registros).toEqual([
      {
        evento: { usuarioId: 'u1', accion: 'sesion.cerrar', entidad: 'session', entidadId: 's1' },
        contexto,
      },
    ]);
  });

  it('BR-70: si la sesión sigue en la base, no registra nada', async () => {
    const bitacora = new BitacoraEnMemoria();

    await registrarCierreSesion(
      { unidadDeTrabajo: bitacora, bitacora },
      contexto,
      sesion,
      async () => true,
    );

    expect(bitacora.registros).toEqual([]);
  });
});
