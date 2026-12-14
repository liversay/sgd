import { describe, expect, it } from 'vitest';
import { archivosIniciales, revisarPresupuesto } from './presupuesto-bundle.ts';

const KB = 1024;

describe('presupuesto de la SPA', () => {
  it('TEC: la carga inicial son el script, la hoja de estilos y los modulepreload de index.html', () => {
    const html = `<script type="module" crossorigin src="/assets/index-a.js"></script>
      <link rel="modulepreload" crossorigin href="/assets/react-b.js">
      <link rel="stylesheet" crossorigin href="/assets/index-c.css">
      <link rel="icon" href="/favicon.svg">`;
    expect(archivosIniciales(html).sort()).toEqual(['index-a.js', 'index-c.css', 'react-b.js']);
  });

  it('TEC: se cumple con la carga inicial y cada sección bajo su límite', () => {
    const r = revisarPresupuesto(
      [
        { nombre: 'index-a.js', bytesGzip: 120 * KB },
        { nombre: 'index-c.css', bytesGzip: 10 * KB },
        { nombre: 'PantallaSig-d.js', bytesGzip: 30 * KB },
      ],
      ['index-a.js', 'index-c.css'],
      { inicialKb: 160, seccionKb: 40 },
    );
    expect(r.errores).toEqual([]);
    expect(r.resumen).toContain('Carga inicial 130.0 KB de 160 KB');
  });

  it('TEC: falla si la carga inicial o una sección se pasan', () => {
    const r = revisarPresupuesto(
      [
        { nombre: 'index-a.js', bytesGzip: 155 * KB },
        { nombre: 'index-c.css', bytesGzip: 10 * KB },
        { nombre: 'PantallaSig-d.js', bytesGzip: 41 * KB },
      ],
      ['index-a.js', 'index-c.css'],
      { inicialKb: 160, seccionKb: 40 },
    );
    expect(r.errores).toHaveLength(2);
    expect(r.errores[0]).toContain('165.0 KB');
    expect(r.errores[1]).toContain('PantallaSig-d.js');
  });

  it('TEC: falla si index.html pide un archivo que no está', () => {
    const r = revisarPresupuesto([], ['index-a.js']);
    expect(r.errores[0]).toContain('index-a.js');
  });
});
