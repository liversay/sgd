import type { Context } from 'hono';
import { z } from 'zod';
import type { ContextoAuditoria } from '../../aplicacion/bitacora/puertos.js';
import { ErrorDeValidacion, ErrorNoEncontrado } from '../../aplicacion/errores.js';
import type { Actor } from '../../aplicacion/seguridad/servicio-seguridad.js';
import { CABECERA_IP_CLIENTE } from '../../infraestructura/auth/crear-auth.js';
import '../contexto-usuario.js';

/** Quién hace la petición y desde dónde, para la bitácora. */
export function actorDe(c: Context): Actor {
  const contexto: ContextoAuditoria = {
    ip: c.req.header(CABECERA_IP_CLIENTE) ?? null,
    userAgent: c.req.header('User-Agent') ?? null,
    requestId: c.get('requestId') ?? null,
  };
  return { usuarioId: c.get('usuario').usuarioId, contexto };
}

/** `:id` de la ruta; uno mal formado no existe. */
export function idDeRuta(c: Context, parametro = 'id'): string {
  const id = z.uuid().safeParse(c.req.param(parametro));
  if (!id.success) throw new ErrorNoEncontrado();
  return id.data;
}

/** Cuerpo JSON validado con Zod; si no cumple, `422 VALIDACION` con `detalles`. */
export async function cuerpoDe<T>(c: Context, esquema: z.ZodType<T>): Promise<T> {
  const bruto = await c.req.json().catch(() => undefined);
  return validar(esquema, bruto);
}

export function validar<T>(esquema: z.ZodType<T>, valor: unknown): T {
  const r = esquema.safeParse(valor);
  if (r.success) return r.data;
  throw new ErrorDeValidacion(
    r.error.issues.map((i) => ({ campo: i.path.join('.'), codigo: i.code, mensaje: i.message })),
  );
}
