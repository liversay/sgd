import { useEffect, useRef, useState } from 'react';

// Compartida entre pestañas: la sesión es una sola y quien trabaja en otra pestaña no está inactivo.
const CLAVE = 'sgd.ultimaActividad';
const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];
/** Si tras `alCerrar` sigue montado, el cierre falló. */
const REINTENTO_MS = 60_000;

export const marcarActividad = () => localStorage.setItem(CLAVE, String(Date.now()));
export const olvidarActividad = () => localStorage.removeItem(CLAVE);
/** Sin marca, el plazo cuenta como vencido (`Number(null)` es 0). */
const restante = (limite: number) => Number(localStorage.getItem(CLAVE)) + limite - Date.now();

/**
 * Llama a `alCerrar` tras `minutos` sin actividad de la persona (docs/06 §2.5), también si el plazo
 * venció con la página cerrada. Devuelve `true` desde que vence: no mostrar nada protegido.
 */
export function useInactividad(minutos: number, alCerrar: () => void): boolean {
  // Se calcula en el primer render para que el contenido de una sesión vencida no llegue a verse.
  const [vencida, setVencida] = useState(
    () => localStorage.getItem(CLAVE) !== null && restante(minutos * 60_000) <= 0,
  );
  // En un ref: StrictMode repite el efecto y no debe pedir dos cierres.
  const ultimoIntento = useRef(-Infinity);
  const cerrarRef = useRef(alCerrar);
  useEffect(() => {
    cerrarRef.current = alCerrar;
  }, [alCerrar]);

  useEffect(() => {
    const limite = minutos * 60_000;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const cerrar = () => {
      setVencida(true);
      if (Date.now() - ultimoIntento.current < REINTENTO_MS) return;
      ultimoIntento.current = Date.now();
      cerrarRef.current();
    };
    const revisar = () => {
      clearTimeout(temporizador);
      const falta = restante(limite);
      // Solo un inicio de sesión posterior (en otra pestaña) renueva una marca ya vencida.
      if (falta <= 0) cerrar();
      else setVencida(false);
      temporizador = setTimeout(revisar, falta > 0 ? falta : REINTENTO_MS);
    };
    // Con el equipo suspendido los temporizadores no corren: el primer movimiento al volver no
    // debe reiniciar un plazo ya vencido.
    const actividad = () => (restante(limite) <= 0 ? cerrar() : marcarActividad());

    // Una marca vencida no se pisa: recargar o reabrir la página no es seguir activo.
    if (localStorage.getItem(CLAVE) === null || restante(limite) > 0) marcarActividad();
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

  return vencida;
}
