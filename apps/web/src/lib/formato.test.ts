import { describe, expect, it } from 'vitest';
import { formatoMonto, montoConComas, montoEscrito } from './formato';

describe('formato de montos', () => {
  it('muestra comas en los miles y siempre dos decimales', () => {
    expect(formatoMonto('100000')).toBe('100,000.00');
    expect(formatoMonto('1500.5')).toBe('1,500.50');
    expect(formatoMonto('0')).toBe('0.00');
    expect(formatoMonto('1234567.891')).toBe('1,234,567.89');
    expect(formatoMonto(null)).toBe('');
    expect(formatoMonto('')).toBe('');
  });

  it('lo que se escribe queda sin comas y con hasta dos decimales', () => {
    expect(montoEscrito('1,234,5')).toBe('12345');
    expect(montoEscrito('abc12.345')).toBe('12.34');
    expect(montoEscrito('007')).toBe('7');
    expect(montoEscrito('1.2.3')).toBe('1.23');
    expect(montoEscrito('.5')).toBe('.5');
  });

  it('pone comas mientras se escribe, sin tocar los decimales', () => {
    expect(montoConComas('1234567')).toBe('1,234,567');
    expect(montoConComas('1234.5')).toBe('1,234.5');
    expect(montoConComas('999')).toBe('999');
    expect(montoConComas('')).toBe('');
  });
});
