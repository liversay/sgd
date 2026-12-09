import { describe, expect, it } from 'vitest';
import { respuestaErrorSchema, respuestaSaludSchema } from './index.js';

describe('respuestaSaludSchema', () => {
  it('CA-INF-01: acepta la respuesta de salud correcta', () => {
    const respuesta = { datos: { estado: 'ok', baseDatos: 'ok' } };

    expect(respuestaSaludSchema.parse(respuesta)).toEqual(respuesta);
  });

  it('CA-INF-01: rechaza baseDatos distinto de ok', () => {
    const respuesta = { datos: { estado: 'ok', baseDatos: 'caida' } };

    expect(respuestaSaludSchema.safeParse(respuesta).success).toBe(false);
  });
});

describe('respuestaErrorSchema', () => {
  it('CA-INF-01: el error exige codigo, mensaje y traceId', () => {
    const minimo = { codigo: 'SERVICIO_NO_DISPONIBLE', mensaje: 'No responde.', traceId: 'abc' };
    const completo = {
      ...minimo,
      regla: 'BR-37',
      detalles: [{ campo: 'monto', codigo: 'requerido', mensaje: 'Obligatorio.', regla: 'BR-18' }],
    };

    expect(respuestaErrorSchema.parse({ error: minimo })).toEqual({ error: minimo });
    expect(respuestaErrorSchema.parse({ error: completo })).toEqual({ error: completo });

    for (const campo of ['codigo', 'mensaje', 'traceId']) {
      const error = Object.fromEntries(Object.entries(minimo).filter(([clave]) => clave !== campo));

      expect(respuestaErrorSchema.safeParse({ error }).success, `sin ${campo}`).toBe(false);
    }
  });
});
