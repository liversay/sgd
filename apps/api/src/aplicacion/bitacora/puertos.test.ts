import { describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import type { ContextoAuditoria, EventoNuevo, Transaccion } from './puertos.js';

const contexto: ContextoAuditoria = { ip: '10.0.0.1', userAgent: 'prueba', requestId: 'r-1' };
const evento: EventoNuevo = {
  usuarioId: null,
  accion: 'usuario.crear',
  entidad: 'usuario',
  entidadId: 'u-1',
};

describe('bitácora en memoria', () => {
  it('BR-70: el evento queda cuando la transacción termina bien', async () => {
    const bitacora = new BitacoraEnMemoria();

    const resultado = await bitacora.ejecutar(async (tx) => {
      await bitacora.registrar(tx, evento, contexto);
      expect(bitacora.registros).toEqual([]);
      return 'hecho';
    });

    expect(resultado).toBe('hecho');
    expect(bitacora.registros).toEqual([{ evento, contexto }]);
  });

  it('BR-70: si la transacción falla, el evento no queda', async () => {
    const bitacora = new BitacoraEnMemoria();

    const trabajo = bitacora.ejecutar(async (tx) => {
      await bitacora.registrar(tx, evento, contexto);
      throw new Error('falla el cambio');
    });

    await expect(trabajo).rejects.toThrow('falla el cambio');
    expect(bitacora.registros).toEqual([]);
  });

  it('BR-70: no se puede registrar con una transacción ya terminada', async () => {
    const bitacora = new BitacoraEnMemoria();
    let guardada: Transaccion | undefined;
    await bitacora.ejecutar((tx) => {
      guardada = tx;
      return Promise.resolve();
    });

    await expect(bitacora.registrar(guardada!, evento, contexto)).rejects.toThrow('transacción');
  });

  it('BR-70: permite simular que la inserción del evento falla', async () => {
    const bitacora = new BitacoraEnMemoria();
    bitacora.fallo = new Error('sin bitácora');

    const trabajo = bitacora.ejecutar((tx) => bitacora.registrar(tx, evento, contexto));

    await expect(trabajo).rejects.toThrow('sin bitácora');
    expect(bitacora.registros).toEqual([]);
  });
});
