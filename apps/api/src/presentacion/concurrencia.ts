import type { Context } from 'hono';
import { ErrorEdicionConcurrente } from '../aplicacion/errores.js';

/** Falta `If-Match` en un `PATCH` o `PUT` (428, docs/05 §2.1). */
export class ErrorPrecondicionRequerida extends Error {
  constructor(
    mensaje = 'Falta la cabecera If-Match con la versión del registro que se quiere modificar.',
  ) {
    super(mensaje);
    this.name = 'ErrorPrecondicionRequerida';
  }
}

/** `ETag` débil con la última modificación al milisegundo (docs/05 §1). */
export const etagDe = (actualizadoEn: Date) => `W/"${actualizadoEn.getTime()}"`;

/** Pone la cabecera `ETag` de la versión del recurso. */
export function conEtag(c: Context, actualizadoEn: Date | null | undefined): void {
  if (actualizadoEn) c.header('ETag', etagDe(actualizadoEn));
}

const FORMATO = /^(?:W\/)?"(\d{1,15})"$/;

/**
 * Versión que el cliente leyó, tomada de `If-Match` (docs/05 §1). Sin la cabecera → `428`; con un
 * valor que no es un `ETag` de esta API (incluido `*`) → `412`, porque no puede coincidir.
 */
export function versionEsperada(c: Context): Date {
  const valor = c.req.header('If-Match')?.trim();
  if (!valor) throw new ErrorPrecondicionRequerida();
  const m = FORMATO.exec(valor);
  if (!m) throw new ErrorEdicionConcurrente();
  return new Date(Number(m[1]));
}
