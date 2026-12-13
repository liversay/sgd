import { describe, expect, it } from 'vitest';
import {
  anioEnPanama,
  calcularSemaforo,
  calcularVencimiento,
  diasHabilesCompletos,
  formatearNumero,
  umbralDeAviso,
} from './plazo.js';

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

describe('TEC: días hábiles completos y semáforo (BR-45, BR-47, BR-90)', () => {
  const feriados = new Set(['2026-12-08', '2026-12-25', '2027-01-01']);

  it('el día de entrada y el día en curso no cuentan; el fin de semana tampoco', () => {
    const lunes = new Date('2026-12-14T14:00:00Z');
    expect(diasHabilesCompletos(lunes, new Date('2026-12-15T22:00:00Z'), feriados)).toBe(0);
    expect(diasHabilesCompletos(lunes, new Date('2026-12-16T05:01:00Z'), feriados)).toBe(1);
    // Viernes → lunes: el sábado y el domingo no cuentan.
    const viernes = new Date('2026-12-11T15:00:00Z');
    expect(diasHabilesCompletos(viernes, new Date('2026-12-15T05:01:00Z'), feriados)).toBe(1);
  });

  it('los feriados no cuentan y los días son de Panamá, no de UTC', () => {
    const lunes = new Date('2026-12-07T14:00:00Z');
    // El martes 8 es feriado: al llegar el jueves 10 completó el miércoles 9.
    expect(diasHabilesCompletos(lunes, new Date('2026-12-10T05:01:00Z'), feriados)).toBe(1);
    // Jueves 22:30 de Panamá es viernes 03:30 UTC: el día de entrada es el jueves.
    const tarde = new Date('2026-12-04T03:30:00Z');
    expect(diasHabilesCompletos(tarde, new Date('2026-12-05T05:01:00Z'), feriados)).toBe(1);
  });

  it('el umbral de aviso es floor(plazo × porcentaje)', () => {
    for (const [plazo, pct, umbral] of [
      [30, 75, 22],
      [30, 50, 15],
      [30, 99, 29],
      [10, 75, 7],
      [1, 75, 0],
    ] as const) {
      expect(umbralDeAviso(plazo, pct)).toBe(umbral);
    }
  });

  it('en tiempo, por vencer y vencido según el umbral y el vencimiento', () => {
    const ingreso = new Date('2026-11-16T14:00:00Z');
    const vence = calcularVencimiento(ingreso, 30, feriados);
    const base = { ingreso, vence, plazoDias: 30, porcentaje: 75, feriados };
    expect(calcularSemaforo({ ...base, ahora: new Date('2026-12-17T23:00:00Z') })).toBe(
      'EN_TIEMPO',
    );
    expect(calcularSemaforo({ ...base, ahora: new Date('2026-12-18T05:01:00Z') })).toBe(
      'POR_VENCER',
    );
    expect(calcularSemaforo({ ...base, ahora: vence })).toBe('POR_VENCER');
    expect(calcularSemaforo({ ...base, ahora: new Date(vence.getTime() + 1) })).toBe('VENCIDO');
  });
});
