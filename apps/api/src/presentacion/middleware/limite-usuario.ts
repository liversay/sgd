import type { MiddlewareHandler } from 'hono';
import { ErrorDemasiadasSolicitudes } from '../../aplicacion/errores.js';
import '../contexto-usuario.js';

export type Limite = { limite: number; ventanaMs: number };

const MINUTO = 60_000;
/** Los límites por usuario de docs/06 §8.4. El del inicio de sesión lo lleva Better Auth. */
export const LIMITES = {
  /** Toda ruta de `/api/v1` con sesión, también las que tienen un límite propio. */
  general: { limite: 300, ventanaMs: MINUTO },
  contrasena: { limite: 3, ventanaMs: MINUTO },
  extraccion: { limite: 20, ventanaMs: MINUTO },
  /** Las exportaciones CSV suman juntas: documentos, expedientes, bitácora y SIG. */
  exportaciones: { limite: 10, ventanaMs: 60 * MINUTO },
} satisfies Record<string, Limite>;
export type LimitesApi = Record<keyof typeof LIMITES, Limite>;

export type Limitador = {
  /** Cuenta una petición de `clave`; si ya no cabe, los segundos que faltan, si no `null`. */
  consumir(clave: string): number | null;
};

/**
 * Ventana deslizante en memoria: a lo sumo `limite` peticiones por clave en `ventanaMs`. Vale
 * para una sola instancia de la API, que es como la levanta Docker Compose; con varias, cada una
 * llevaría su propia cuenta.
 */
export function crearLimitador({
  limite,
  ventanaMs,
  ahora = Date.now,
}: Limite & { ahora?: () => number }): Limitador {
  const usos = new Map<string, number[]>();
  return {
    consumir(clave) {
      const t = ahora();
      const recientes = (usos.get(clave) ?? []).filter((u) => u > t - ventanaMs);
      if (recientes.length >= limite) {
        usos.set(clave, recientes);
        return Math.max(1, Math.ceil((recientes[0]! + ventanaMs - t) / 1000));
      }
      recientes.push(t);
      usos.set(clave, recientes);
      return null;
    },
  };
}

/** `429 DEMASIADAS_SOLICITUDES` con `Retry-After` al superar el límite del usuario (docs/06 §8.4). */
export function limitePorUsuario(limitador: Limitador): MiddlewareHandler {
  return async (c, next) => {
    const espera = limitador.consumir(c.get('usuario').usuarioId);
    if (espera !== null) throw new ErrorDemasiadasSolicitudes(espera);
    await next();
  };
}
