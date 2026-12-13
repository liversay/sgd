import { describe, expect, it } from 'vitest';
import { montoAlcanza, validarMonto } from './monto.js';

describe('validarMonto (BR-16)', () => {
  it.each([
    ['1500', '1500.00'],
    ['0.01', '0.01'],
    ['25000.5', '25000.50'],
    [48500, '48500.00'],
    ['  7.25 ', '7.25'],
  ])('TEC: acepta %s como %s', (entrada, esperado) => {
    expect(validarMonto(entrada)).toEqual({ ok: true, valor: esperado });
  });

  it.each([
    [0, 'El monto debe ser mayor que 0'],
    ['0.00', 'El monto debe ser mayor que 0'],
    ['-10.00', 'El monto debe ser mayor que 0'],
    ['10.555', 'El monto admite como máximo 2 decimales'],
  ])('TEC: rechaza %s', (entrada, mensaje) => {
    expect(validarMonto(entrada)).toEqual({ ok: false, mensaje });
  });

  it.each([null, undefined, '', 'abc', '1e3', {}, NaN])(
    'TEC: rechaza %s por no ser decimal',
    (v) => {
      expect(validarMonto(v).ok).toBe(false);
    },
  );

  it('TEC: rechaza un monto que no cabe en numeric(18,2)', () => {
    expect(validarMonto('12345678901234567.00').ok).toBe(false);
    expect(validarMonto('1234567890123456.99').ok).toBe(true);
  });
});

describe('montoAlcanza (BR-38)', () => {
  it('TEC: compara con >= sin coma flotante', () => {
    expect(montoAlcanza('25000.00', '25000.00')).toBe(true);
    expect(montoAlcanza('24999.99', '25000.00')).toBe(false);
    expect(montoAlcanza('48500.00', '25000.00')).toBe(true);
    expect(montoAlcanza('0.30', '0.3')).toBe(true);
  });
});
