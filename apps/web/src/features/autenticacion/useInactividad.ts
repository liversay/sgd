import { useEffect, useRef } from 'react';

// Compartida entre pestañas: la sesión es una sola y quien trabaja en otra pestaña no está inactivo.
const CLAVE = 'sgd.ultimaActividad';
const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];
/** Si tras `alCerrar` sigue montado, el cierre falló. */
const REINTENTO_MS = 60_000;

/** Llama a `alCerrar` tras `minutos` sin actividad de la persona (docs/06 §2.5). */
export function useInactividad(minutos: number, alCerrar: () => void): void {
  const cerrarRef = useRef(alCerrar);
  useEffect(() => {
    cerrarRef.current = alCerrar;
  }, [alCerrar]);

  useEffect(() => {
    const limite = minutos * 60_000;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    let ultimoIntento = -Infinity;

    const marcar = () => localStorage.setItem(CLAVE, String(Date.now()));
    const restante = () => Number(localStorage.getItem(CLAVE)) + limite - Date.now();
    const cerrar = () => {
      if (Date.now() - ultimoIntento < REINTENTO_MS) return;
      ultimoIntento = Date.now();
      cerrarRef.current();
    };
    const revisar = () => {
      clearTimeout(temporizador);
      const falta = restante();
      if (falta <= 0) cerrar();
      temporizador = setTimeout(revisar, falta > 0 ? falta : REINTENTO_MS);
    };
    // Con el equipo suspendido los temporizadores no corren: el primer movimiento al volver no
    // debe reiniciar un plazo ya vencido.
    const actividad = () => (restante() <= 0 ? cerrar() : marcar());

    marcar();
    revisar();
    const opciones = { capture: true, passive: true };
    for (const evento of EVENTOS) window.addEventListener(evento, actividad, opciones);
    document.addEventListener('visibilitychange', revisar);

    return () => {
      clearTimeout(temporizador);
      for (const evento of EVENTOS) window.removeEventListener(evento, actividad, opciones);
      document.removeEventListener('visibilitychange', revisar);
    };
  }, [minutos]);
}
