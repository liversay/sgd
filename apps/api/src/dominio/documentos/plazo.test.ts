import { describe, expect, it } from 'vitest';
import { anioEnPanama, calcularVencimiento, formatearNumero } from './plazo.js';

const FERIADOS = new Set(['2026-12-08', '2026-12-25', '2027-01-01']);
// Panamá es UTC-5 todo el año: el final del día local es 04:59:59.999 UTC del día siguiente.
const finDeDia = (fecha: string) => {
  const d = new Date(`${fecha}T04:59:59.999Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
};

describe('TEC: calcularVencimiento (BR-45, docs/09 §2)', () => {
  it.each([
    ['2026-11-16T14:00:00Z', '2026-12-30'],
    ['2026-12-01T14:00:00Z', '2027-01-15'],
    ['2026-12-03T14:00:00Z', '2027-01-19'],
    ['2026-12-04T14:00:00Z', '2027-01-20'],
    ['2026-12-14T14:00:00Z', '2027-01-27'],
    ['2026-12-16T14:00:00Z', '2027-01-29'],
  ])('entrada %s vence al final de %s', (entrada, vence) => {
    expect(calcularVencimiento(new Date(entrada), 30, FERIADOS).toISOString()).toBe(
      finDeDia(vence),
    );
  });

  it('la hora de Panamá decide el día de entrada', () => {
    // 2026-12-15T02:00Z es lunes 14 a las 21:00 en Panamá.
    expect(calcularVencimiento(new Date('2026-12-15T02:00:00Z'), 30, FERIADOS).toISOString()).toBe(
      finDeDia('2027-01-27'),
    );
  });

  it('con otro plazo cuenta ese número de días hábiles', () => {
    expect(calcularVencimiento(new Date('2026-12-14T14:00:00Z'), 1, FERIADOS).toISOString()).toBe(
      finDeDia('2026-12-15'),
    );
  });
});

describe('TEC: anioEnPanama y formatearNumero (BR-01, BR-02, BR-90)', () => {
  it('el año sale de la hora de Panamá', () => {
    expect(anioEnPanama(new Date('2027-01-01T04:30:00Z'))).toBe(2026);
    expect(anioEnPanama(new Date('2027-01-01T05:00:05Z'))).toBe(2027);
  });

  it('el número lleva el año y el correlativo de 6 dígitos', () => {
    expect(formatearNumero(2026, 1)).toBe('SGD-2026-000001');
    expect(formatearNumero(2027, 123456)).toBe('SGD-2027-123456');
  });
});
