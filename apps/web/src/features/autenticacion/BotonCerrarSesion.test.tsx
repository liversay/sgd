import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BotonCerrarSesion } from './BotonCerrarSesion';

describe('BotonCerrarSesion', () => {
  it('TEC: pide el cierre y se desactiva mientras está en curso', () => {
    const alCerrar = vi.fn();
    const { rerender } = render(<BotonCerrarSesion alCerrar={alCerrar} pendiente={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(alCerrar).toHaveBeenCalledTimes(1);

    rerender(<BotonCerrarSesion alCerrar={alCerrar} pendiente />);
    expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true);
  });
});
