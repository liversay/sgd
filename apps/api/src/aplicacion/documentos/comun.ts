import type { DetalleError } from '../errores.js';

export const detalle = (
  campo: string,
  codigo: string,
  mensaje: string,
  regla?: string,
): DetalleError => ({
  campo,
  codigo,
  mensaje,
  ...(regla ? { regla } : {}),
});

export const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
