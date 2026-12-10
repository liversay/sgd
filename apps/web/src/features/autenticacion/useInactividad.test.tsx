import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInactividad } from './useInactividad';

const MINUTO = 60_000;
const avanzar = (minutos: number) => vi.advanceTimersByTime(minutos * MINUTO);

function montar() {
  const alCerrar = vi.fn();
  const vista = renderHook(() => useInactividad(30, alCerrar));
  return { alCerrar, ...vista };
}

describe('useInactividad', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it('BR-61: cierra a los 30 minutos sin actividad y no a los 29', () => {
    const { alCerrar } = montar();
    avanzar(29);
    expect(alCerrar).not.toHaveBeenCalled();
    avanzar(1);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it.each(['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'])(
    'BR-61: la actividad (%s) reinicia el conteo',
    (evento) => {
      const { alCerrar } = montar();
      avanzar(29);
      window.dispatchEvent(new Event(evento));
      avanzar(29);
      expect(alCerrar).not.toHaveBeenCalled();
      avanzar(1);
      expect(alCerrar).toHaveBeenCalledTimes(1);
    },
  );

  it('BR-61: la actividad en otra pestaña también cuenta', () => {
    const { alCerrar } = montar();
    avanzar(29);
    // Lo que escribe otra pestaña de la SPA al detectar actividad.
    localStorage.setItem('sgd.ultimaActividad', String(Date.now()));
    avanzar(29);
    expect(alCerrar).not.toHaveBeenCalled();
    avanzar(1);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it.each(['pointermove', 'visibilitychange'])(
    'BR-61: al volver de la suspensión del equipo, %s cierra en vez de reiniciar',
    (evento) => {
      const { alCerrar } = montar();
      // El reloj avanza sin que corran los temporizadores.
      vi.setSystemTime(Date.now() + 45 * MINUTO);
      (evento === 'visibilitychange' ? document : window).dispatchEvent(new Event(evento));
      expect(alCerrar).toHaveBeenCalledTimes(1);
    },
  );

  it('TEC: si sigue montado (el cierre falló), reintenta cada minuto y sin avalanchas', () => {
    const { alCerrar } = montar();
    avanzar(30);
    window.dispatchEvent(new Event('pointermove'));
    window.dispatchEvent(new Event('pointermove'));
    expect(alCerrar).toHaveBeenCalledTimes(1);
    avanzar(1);
    expect(alCerrar).toHaveBeenCalledTimes(2);
  });

  it('BR-61: al montar con una marca vencida cierra sin pisarla y lo indica', () => {
    const marca = String(Date.now() - 31 * MINUTO);
    localStorage.setItem('sgd.ultimaActividad', marca);
    const { alCerrar, result } = montar();
    expect(alCerrar).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(true);
    expect(localStorage.getItem('sgd.ultimaActividad')).toBe(marca);
  });

  it('BR-61: al montar con una marca reciente la renueva y no cierra', () => {
    localStorage.setItem('sgd.ultimaActividad', String(Date.now() - 29 * MINUTO));
    const { alCerrar, result } = montar();
    expect(result.current).toBe(false);
    avanzar(29);
    expect(alCerrar).not.toHaveBeenCalled();
  });

  it('TEC: al desmontarse deja de contar', () => {
    const { alCerrar, unmount } = montar();
    unmount();
    avanzar(60);
    window.dispatchEvent(new Event('pointermove'));
    expect(alCerrar).not.toHaveBeenCalled();
  });
});
