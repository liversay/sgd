import { describe, expect, it } from 'vitest';
import { analizar } from './trazabilidad.ts';

const reglasMd = ['| BR-01 | Una regla. |', '| BR-02 | Otra regla. |'].join('\n');
const criteriosMd = [
  '### CA-INF-03 · Integración continua',
  '',
  '**Issue:** #14 · **Verifica:** BR-01, BR-02',
  '',
  '### CA-INF-04 · Soporte',
  '',
  '**Issue:** #14 · **Verifica:** — (soporte técnico)',
].join('\n');

const base = {
  reglasMd,
  criteriosMd,
  titulosPruebas: ['CA-INF-03: BR-01 y BR-02 se verifican', 'CA-INF-04: soporte'],
  exigidos: ['CA-INF-03'],
};

describe('trazabilidad', () => {
  it('CA-INF-03: el caso limpio no tiene errores y genera el informe', () => {
    const { errores, informe } = analizar(base);
    expect(errores).toEqual([]);
    expect(informe).toContain('CA-INF-03');
    expect(informe).toContain('BR-01');
  });

  it('CA-INF-03: falla si un título cita un id inexistente', () => {
    const { errores } = analizar({
      ...base,
      titulosPruebas: [...base.titulosPruebas, 'CA-ZZZ-99: algo', 'CA-INF-03: BR-77 no existe'],
    });
    expect(errores.join('\n')).toContain('CA-ZZZ-99');
    expect(errores.join('\n')).toContain('BR-77');
  });

  it('CA-INF-03: falla si una línea Verifica cita una BR inexistente', () => {
    const { errores } = analizar({
      ...base,
      criteriosMd: criteriosMd.replace('BR-01, BR-02', 'BR-01, BR-02, BR-55'),
    });
    expect(errores.join('\n')).toContain('BR-55');
  });

  it('CA-INF-03: falla si una BR de 03 no tiene escenario', () => {
    const { errores } = analizar({
      ...base,
      reglasMd: `${reglasMd}\n| BR-03 | Huérfana. |`,
    });
    expect(errores.join('\n')).toContain('BR-03');
  });

  it('CA-INF-03: falla si un CA exigido no existe', () => {
    const { errores } = analizar({ ...base, exigidos: ['CA-INF-03', 'CA-XXX-01'] });
    expect(errores.join('\n')).toContain('CA-XXX-01');
  });

  it('CA-INF-03: falla si ninguna prueba empieza por un CA exigido', () => {
    const { errores } = analizar({ ...base, titulosPruebas: ['CA-INF-04: soporte'] });
    expect(errores.join('\n')).toContain('CA-INF-03');
  });

  it('CA-INF-03: falla si una BR del Verifica de un CA exigido no aparece en ningún título', () => {
    const { errores } = analizar({
      ...base,
      titulosPruebas: ['CA-INF-03: BR-01 se verifica', 'CA-INF-04: soporte'],
    });
    expect(errores).toHaveLength(1);
    expect(errores[0]).toContain('BR-02');
  });

  it('CA-INF-03: un CA no exigido sin pruebas no es un error', () => {
    const { errores } = analizar({ ...base, titulosPruebas: ['CA-INF-03: BR-01 y BR-02'] });
    expect(errores).toEqual([]);
  });

  it('CA-INF-03: falla si no se reconoce ninguna BR en docs/03', () => {
    const { errores } = analizar({ ...base, reglasMd: 'sin tabla', exigidos: [] });
    expect(errores.join('\n')).toContain('ninguna BR en docs/03');
  });

  it('CA-INF-03: falla si no se reconoce ningún CA en docs/09', () => {
    const { errores } = analizar({ ...base, criteriosMd: 'sin encabezados', exigidos: [] });
    expect(errores.join('\n')).toContain('ningún CA en docs/09');
  });
});
