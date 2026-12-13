import { describe, expect, it } from 'vitest';
import { aplicarRegla, normalizarValor, validarPatron } from './reglas.js';

const TEXTO = `Memorando
De: Dirección General
Para: Legal
Asunto: Revisión de contrato
Total a pagar: B/. 1,500.00
Descripción: Solicita revisión del contrato de arriendo`;

describe('reglas de extracción (BR-25)', () => {
  it('CA-EXT-02: la etiqueta toma lo que sigue hasta el fin de la línea', () => {
    const r = (etiqueta: string) =>
      aplicarRegla(TEXTO, { campo: 'x', metodo: 'ETIQUETA', etiqueta, patron: null });
    expect(r('De:')).toBe('Dirección General');
    expect(r('asunto:')).toBe('Revisión de contrato');
    expect(r('Centro de costo:')).toBeNull();
    expect(
      aplicarRegla(TEXTO, { campo: 'x', metodo: 'ETIQUETA', etiqueta: null, patron: null }),
    ).toBeNull();
  });

  it('CA-EXT-02: el patrón devuelve su grupo de captura', () => {
    const r = (patron: string | null) =>
      aplicarRegla(TEXTO, { campo: 'x', metodo: 'PATRON', etiqueta: null, patron });
    expect(r('Descripción:\\s*(.+)')).toBe('Solicita revisión del contrato de arriendo');
    expect(r('Total a pagar:\\s*B/\\.\\s*([\\d,]+\\.\\d{2})')).toBe('1,500.00');
    expect(r('Nada:\\s*(.+)')).toBeNull();
    expect(r('Para:(\\s*)')).toBeNull();
    expect(r('(')).toBeNull();
    expect(r(null)).toBeNull();
  });

  it('CA-EXT-01: el patrón válido tiene exactamente un grupo y hasta 500 caracteres', () => {
    expect(validarPatron('Descripción:\\s*(.+)')).toBeNull();
    expect(validarPatron('Asunto:.+')).toBe('El patrón debe tener un grupo de captura.');
    expect(validarPatron('(a)(b)')).toBe('El patrón debe tener un grupo de captura.');
    expect(validarPatron('Asunto:(')).toBe('El patrón no es una expresión regular válida.');
    expect(validarPatron('(?:a)(b)')).toBeNull();
    expect(validarPatron('')).toMatch(/obligatorio/);
    // ReDoS: un cuantificador sobre un grupo que ya tiene otro.
    for (const malo of ['(a+)+$', '(.*)*(x)', '((a|b)*)+(c)', '(\\w+\\s?){2,}(x)', '(a+){1,}(b)'])
      expect(validarPatron(malo), malo).toMatch(/anidados/);
    // Lo que no es anidado sigue pasando: clases, escapes y grupos sin cuantificar.
    for (const bueno of [
      'Total:\\s*([\\d,]+\\.\\d{2})',
      '(?:a|b)(x+)',
      '[+*]\\s*(.+)',
      '\\(a+\\)+(x)',
    ])
      expect(validarPatron(bueno), bueno).toBeNull();
    expect(validarPatron(`(${'a'.repeat(500)})`)).toMatch(/obligatorio/);
  });
});

describe('límites de la extracción (seguridad)', () => {
  it('CA-EXT-02: la regla solo mira los primeros 50 000 caracteres y devuelve a lo sumo 1 000', () => {
    const largo = `Relleno ${'x'.repeat(60_000)}\nAsunto: tarde`;
    const r = { campo: 'a', metodo: 'ETIQUETA' as const, etiqueta: 'Asunto:', patron: null };
    expect(aplicarRegla(largo, r)).toBeNull();
    const larguisimo = `Asunto: ${'y'.repeat(5_000)}`;
    expect(aplicarRegla(larguisimo, r)!.length).toBeLessThanOrEqual(1_000);
  });
});

describe('normalización de valores (docs/05 §5.5)', () => {
  const n = (...a: Parameters<typeof normalizarValor>) => normalizarValor(...a);

  it('CA-EXT-02: el monto se propone sin separadores de miles y con 2 decimales', () => {
    expect(n('B/. 1,500.00', 'decimal', null, null, true)).toEqual({ ok: true, valor: '1500.00' });
    expect(n('1500', 'decimal', null, null, true)).toEqual({ ok: true, valor: '1500.00' });
  });

  it('CA-EXT-02: un monto con 3 decimales, cero o texto no se propone', () => {
    for (const crudo of ['1,500.005', '0', 'mil', '-5']) {
      expect(n(crudo, 'decimal', null, null, true)).toEqual({ ok: false });
    }
  });

  it('CA-EXT-02: números, decimales, fechas y booleanos se normalizan', () => {
    expect(n('1,200', 'numero')).toEqual({ ok: true, valor: 1200 });
    expect(n('2.5', 'numero')).toEqual({ ok: false });
    expect(n('2.5', 'decimal')).toEqual({ ok: true, valor: 2.5 });
    expect(n('24/12/2026', 'fecha')).toEqual({ ok: true, valor: '2026-12-24' });
    expect(n('2026-12-24', 'fecha')).toEqual({ ok: true, valor: '2026-12-24' });
    expect(n('2026-02-30', 'fecha')).toEqual({ ok: false });
    expect(n('hoy', 'fecha')).toEqual({ ok: false });
    expect(n('Sí', 'booleano')).toEqual({ ok: true, valor: true });
    expect(n('falso', 'booleano')).toEqual({ ok: true, valor: false });
    expect(n('quizá', 'booleano')).toEqual({ ok: false });
  });

  it('CA-EXT-02: la validación del campo descarta lo que no cumple', () => {
    expect(n('5', 'numero', null, { min: 1, max: 3 })).toEqual({ ok: false });
    expect(n('2', 'numero', null, { min: 1, max: 3 })).toEqual({ ok: true, valor: 2 });
    expect(n('abcd', 'texto', null, { longitudMax: 3 })).toEqual({ ok: false });
    expect(n('CC-10', 'texto', null, { regex: '^CC-\\d+$' })).toEqual({ ok: true, valor: 'CC-10' });
    expect(n('X', 'texto', null, { regex: '^CC-\\d+$' })).toEqual({ ok: false });
    expect(n('0.5', 'decimal', null, { min: 1 })).toEqual({ ok: false });
  });

  it('CA-EXT-02: las listas aceptan el valor o la etiqueta de una opción existente', () => {
    const opciones = [
      { valor: 'CHEQUE', etiqueta: 'Cheque' },
      { valor: 'EFECTIVO', etiqueta: 'Efectivo' },
    ];
    expect(n('cheque', 'lista', opciones)).toEqual({ ok: true, valor: 'CHEQUE' });
    expect(n('Bitcoin', 'lista', opciones)).toEqual({ ok: false });
    expect(n('Cheque, EFECTIVO', 'lista_multiple', opciones)).toEqual({
      ok: true,
      valor: ['CHEQUE', 'EFECTIVO'],
    });
    expect(n('Cheque, Bitcoin', 'lista_multiple', opciones)).toEqual({ ok: false });
    expect(n('x', 'lista')).toEqual({ ok: false });
  });
});
