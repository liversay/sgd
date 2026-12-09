import { describe, expect, it } from 'vitest';
import { resumirCobertura } from './resumen-cobertura.ts';

const metrica = (covered: number, total: number) => ({
  total,
  covered,
  skipped: 0,
  pct: total === 0 ? 100 : Math.round((covered / total) * 10000) / 100,
});

describe('resumirCobertura', () => {
  it('TEC: genera una tabla Markdown con el total de cada métrica', () => {
    const md = resumirCobertura(
      {
        total: {
          lines: metrica(90, 100),
          statements: metrica(91, 100),
          functions: metrica(8, 10),
          branches: metrica(1, 3),
        },
      },
      'Cobertura (unit)',
    );
    expect(md).toContain('### Cobertura (unit)');
    expect(md).toContain('| Líneas | 90 / 100 | 90% |');
    expect(md).toContain('| Sentencias | 91 / 100 | 91% |');
    expect(md).toContain('| Funciones | 8 / 10 | 80% |');
    expect(md).toContain('| Ramas | 1 / 3 | 33.33% |');
  });

  it('TEC: falla si el resumen no trae el total', () => {
    expect(() => resumirCobertura({}, 'x')).toThrow('total');
  });
});
