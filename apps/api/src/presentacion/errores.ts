import type { RespuestaError } from '@sgd/shared';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Respuesta con el formato de error de docs/05 §2. */
export function responderError(
  c: Context,
  estado: ContentfulStatusCode,
  codigo: string,
  mensaje: string,
) {
  const cuerpo: RespuestaError = { error: { codigo, mensaje, traceId: c.get('requestId') } };
  return c.json(cuerpo, estado);
}

/**
 * `500 ERROR_INTERNO` sin detalles. `detalle` va al log tal cual: debe llegar ya sin datos
 * (correo, token), p. ej. con `describirSinDatos`.
 */
export function errorInterno(c: Context, origen: string, detalle: string) {
  console.error(`[${c.get('requestId')}] ${origen} en ${c.req.method} ${c.req.path}: ${detalle}`);
  return responderError(c, 500, 'ERROR_INTERNO', 'Ocurrió un error inesperado.');
}
