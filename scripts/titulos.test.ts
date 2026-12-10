import { describe, expect, it } from 'vitest';
import { extraerTitulos } from './titulos.ts';

const titulos = (fuente: string) => extraerTitulos(fuente, 'a.test.ts').map((t) => t.titulo);

describe('extraerTitulos', () => {
  it('TEC: extrae títulos normales y de describe', () => {
    const fuente = [
      "describe('Grupo CA-A-01', () => {",
      "  it('CA-A-01: uno', () => {});",
      '  test("CA-A-02: dos", () => {});',
      '  it(`CA-A-03: tres`, () => {});',
      '});',
    ].join('\n');
    expect(titulos(fuente)).toEqual([
      'Grupo CA-A-01',
      'CA-A-01: uno',
      'CA-A-02: dos',
      'CA-A-03: tres',
    ]);
  });

  it('TEC: ignora un título comentado con //', () => {
    expect(titulos("// it('CA-A-01: muerto', () => {});")).toEqual([]);
    expect(titulos("  it('CA-A-02: vivo', () => {}); // it('CA-A-03: x')")).toEqual([
      'CA-A-02: vivo',
    ]);
  });

  it('TEC: ignora un título dentro de un comentario de bloque', () => {
    const fuente = [
      '/*',
      "it('CA-A-01: muerto', () => {});",
      '*/',
      "it('CA-A-02: vivo', () => {});",
    ].join('\n');
    expect(titulos(fuente)).toEqual(['CA-A-02: vivo']);
  });

  it('TEC: ignora it.skip, it.todo y test.skipIf', () => {
    const fuente = [
      "it.skip('CA-A-01: a', () => {});",
      "it.todo('CA-A-02: b');",
      "test.skipIf(true)('CA-A-03: c', () => {});",
      "describe.skip('CA-A-04: d', () => {});",
    ].join('\n');
    expect(titulos(fuente)).toEqual([]);
  });

  it('TEC: no confunde una barra doble dentro de una cadena con un comentario', () => {
    expect(titulos("it('CA-A-01: llama a http://x', () => {});")).toEqual([
      'CA-A-01: llama a http://x',
    ]);
  });

  it('TEC: no cuenta un it( que no está al inicio de la línea', () => {
    expect(titulos('const s = "it(\'CA-A-01: dentro de una cadena\')";')).toEqual([]);
  });

  it('TEC: devuelve cada título con el archivo de origen', () => {
    expect(extraerTitulos("it('CA-A-01: uno', () => {});", 'x/y.spec.ts')).toEqual([
      { titulo: 'CA-A-01: uno', archivo: 'x/y.spec.ts' },
    ]);
  });
});
