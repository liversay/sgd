import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Barras, serieDe } from './Barras';

describe('gráfico de barras del SIG (docs/08)', () => {
  it('TEC: toma el nombre de cada fila y la medida principal', () => {
    const s = serieDe([
      { oficinaId: 'a', oficina: { nombre: 'Legal' }, dias: 3, pendientes: 4 },
      { oficinaId: 'b', oficina: { nombre: 'Finanzas' }, dias: 9, pendientes: 0 },
    ]);
    expect(s).toEqual({
      medida: 'pendientes',
      puntos: [
        { nombre: 'Legal', valor: 4 },
        { nombre: 'Finanzas', valor: 0 },
      ],
    });
  });

  it('TEC: los montos en texto cuentan como números', () => {
    expect(
      serieDe([
        { tercero: 'A', monto: '10.50' },
        { tercero: 'B', monto: '2' },
      ])?.puntos[0],
    ).toEqual({
      nombre: 'A',
      valor: 10.5,
    });
  });

  it('TEC: no grafica una sola fila, filas sin nombre ni series en cero', () => {
    expect(serieDe([{ a: 'x', total: 1 }])).toBeNull();
    expect(serieDe([{ total: 1 }, { total: 2 }])).toBeNull();
    expect(
      serieDe([
        { a: 'x', total: 0 },
        { a: 'y', total: 0 },
      ]),
    ).toBeNull();
    expect(serieDe(['x', 'y'])).toBeNull();
  });

  it('TEC: cada barra muestra su nombre y su valor, y avisa si hay más de doce', () => {
    const puntos = Array.from({ length: 14 }, (_, i) => ({ nombre: `N${i}`, valor: i + 1 }));
    render(<Barras titulo="Pendientes" puntos={puntos} />);
    expect(screen.getByRole('figure', { name: 'Pendientes' })).toBeTruthy();
    expect(screen.getByText('N0')).toBeTruthy();
    expect(screen.queryByText('N13')).toBeNull();
    expect(screen.getByText(/Se grafican 12 de 14/)).toBeTruthy();
  });
});
