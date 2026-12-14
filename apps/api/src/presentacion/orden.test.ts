import { describe, expect, it } from 'vitest';
import { ErrorDeSolicitud } from '../aplicacion/errores.js';
import { leerOrden } from './orden.js';

const CAMPOS = ['numero', 'creadoEn', 'monto'] as const;

describe('leerOrden (docs/05 §3)', () => {
  it('TEC: sin parámetro no hay criterios', () => {
    expect(leerOrden(undefined, CAMPOS)).toEqual([]);
  });

  it('TEC: lee varios campos y el prefijo - como descendente', () => {
    expect(leerOrden('-creadoEn, numero', CAMPOS)).toEqual([
      { campo: 'creadoEn', descendente: true },
      { campo: 'numero', descendente: false },
    ]);
  });

  it.each(['asunto', '', '-', 'numero,', 'numero,-numero'])(
    'TEC: «%s» es una solicitud inválida',
    (texto) => {
      expect(() => leerOrden(texto, CAMPOS)).toThrow(ErrorDeSolicitud);
    },
  );
});
