import type { Context } from 'hono';
import {
  ErrorDeArchivo,
  ErrorDeRegla,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  ErrorDeTransicion,
  ErrorSinPermiso,
  ErrorEdicionConcurrente,
  ErrorDeSolicitud,
  ErrorDemasiadasSolicitudes,
} from '../aplicacion/errores.js';
import { ErrorPrecondicionRequerida } from './concurrencia.js';
import { responderError } from './errores.js';

/** Traduce los errores de aplicación al formato de docs/05 §2; `null` si no es uno de ellos. */
export function responderErrorDeAplicacion(c: Context, error: unknown): Response | null {
  if (error instanceof ErrorDeValidacion) {
    return c.json(
      {
        error: {
          codigo: 'VALIDACION',
          mensaje: error.message,
          detalles: error.detalles,
          traceId: c.get('requestId'),
        },
      },
      422,
    );
  }
  if (error instanceof ErrorDeRegla) {
    return c.json(
      {
        error: {
          codigo: 'REGLA_NEGOCIO',
          mensaje: error.message,
          regla: error.regla,
          traceId: c.get('requestId'),
        },
      },
      422,
    );
  }
  if (error instanceof ErrorDeTransicion) {
    return c.json(
      {
        error: {
          codigo: 'TRANSICION_INVALIDA',
          mensaje: error.message,
          regla: error.regla,
          traceId: c.get('requestId'),
        },
      },
      409,
    );
  }
  if (error instanceof ErrorEdicionConcurrente) {
    return responderError(c, 412, 'EDICION_CONCURRENTE', error.message);
  }
  if (error instanceof ErrorPrecondicionRequerida) {
    return responderError(c, 428, 'PRECONDICION_REQUERIDA', error.message);
  }
  if (error instanceof ErrorNoEncontrado) {
    return responderError(c, 404, 'NO_ENCONTRADO', error.message);
  }
  if (error instanceof ErrorSinPermiso) {
    return responderError(c, 403, 'SIN_PERMISO', error.message);
  }
  if (error instanceof ErrorDeArchivo) {
    return error.motivo === 'DEMASIADO_GRANDE'
      ? responderError(c, 413, 'ARCHIVO_DEMASIADO_GRANDE', error.message)
      : responderError(c, 415, 'TIPO_ARCHIVO_NO_SOPORTADO', error.message);
  }
  if (error instanceof ErrorDeSolicitud) {
    return responderError(c, 400, 'SOLICITUD_INVALIDA', error.message);
  }
  if (error instanceof ErrorDemasiadasSolicitudes) {
    c.header('Retry-After', String(error.segundos));
    return responderError(c, 429, 'DEMASIADAS_SOLICITUDES', error.message);
  }
  if (error instanceof ErrorDuplicado) {
    return responderError(c, 409, 'RECURSO_DUPLICADO', error.message);
  }
  return null;
}
