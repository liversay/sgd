import { describe, expect, it } from 'vitest';
import { extraerTitulos } from './titulos.ts';

describe('extraerTitulos', () => {
  it('CA-INF-03: extrae títulos normales y de describe', () => {
    const fuente = [
      "describe('Grupo CA-A-01', () => {",
      "  it('CA-A-01: uno', () => {});",
      '  test("CA-A-02: dos", () => {});',
      '  it(`CA-A-03: tres`, () => {});',
      '});',
    ].join('\n');
    expect(extraerTitulos(fuente)).toEqual([
      'Grupo CA-A-01',
      'CA-A-01: uno',
      'CA-A-02: dos',
      'CA-A-03: tres',
    ]);
  });

  it('CA-INF-03: ignora un título comentado con //', () => {
    expect(extraerTitulos("// it('CA-A-01: muerto', () => {});")).toEqual([]);
    expect(extraerTitulos("  it('CA-A-02: vivo', () => {}); // it('CA-A-03: x')")).toEqual([
      'CA-A-02: vivo',
    ]);
  });

  it('CA-INF-03: ignora un título dentro de un comentario de bloque', () => {
    const fuente = [
      '/*',
      "it('CA-A-01: muerto', () => {});",
      '*/',
      "it('CA-A-02: vivo', () => {});",
    ].join('\n');
    expect(extraerTitulos(fuente)).toEqual(['CA-A-02: vivo']);
  });

  it('CA-INF-03: ignora it.skip, it.todo y test.skipIf', () => {
    const fuente = [
      "it.skip('CA-A-01: a', () => {});",
      "it.todo('CA-A-02: b');",
      "test.skipIf(true)('CA-A-03: c', () => {});",
      "describe.skip('CA-A-04: d', () => {});",
    ].join('\n');
    expect(extraerTitulos(fuente)).toEqual([]);
  });

  it('CA-INF-03: no confunde una barra doble dentro de una cadena con un comentario', () => {
    expect(extraerTitulos("it('CA-A-01: llama a http://x', () => {});")).toEqual([
      'CA-A-01: llama a http://x',
    ]);
  });

  it('CA-INF-03: no cuenta un it( que no está al inicio de la línea', () => {
    expect(extraerTitulos('const s = "it(\'CA-A-01: dentro de una cadena\')";')).toEqual([]);
  });
});
