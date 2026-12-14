import { respuestaErrorSchema, type PermisoEntrada, type CombinacionValida } from '@sgd/shared';

export type Rol = {
  id: string;
  codigo: string;
  nombre: string;
  activo: boolean;
  actualizadoEn: string;
};
export type PermisoDeRol = {
  id: string;
  modulo: PermisoEntrada['modulo'];
  accion: PermisoEntrada['accion'];
  categoria: 'ADMINISTRATIVO' | 'VALOR' | null;
  tipoDocumentoId: string | null;
  alcanceOficina: 'TODAS' | 'PROPIA';
  activo: boolean;
};
export type UsuarioListado = {
  id: string;
  nombreCompleto: string;
  cargo: string | null;
  activo: boolean;
  rolIds: string[];
  actualizadoEn: string;
};
export type Catalogo = { combinaciones: CombinacionValida[] };

/** Fallo de la API con el mensaje que se le muestra a la persona. */
export class ErrorApi extends Error {
  constructor(
    readonly estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/**
 * `If-Match` de un registro: la versión es su `actualizadoEn` al milisegundo, igual que el `ETag`
 * de la API (docs/05 §1).
 */
export const ifMatchDe = (actualizadoEn: string) => `W/"${new Date(actualizadoEn).getTime()}"`;

/** La API rechazó la edición porque otra persona cambió el registro (412, docs/05 §2.1). */
export const esEdicionConcurrente = (e: unknown) => e instanceof ErrorApi && e.estado === 412;

/**
 * Llamada a la API. `version` es el `actualizadoEn` del registro que se edita: todo `PATCH` y
 * `PUT` lo exige como `If-Match`.
 */
export async function pedir<T>(
  metodo: string,
  ruta: string,
  cuerpo?: unknown,
  version?: string,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
  if (version !== undefined) headers['If-Match'] = ifMatchDe(version);
  const respuesta = await fetch(`/api/v1${ruta}`, {
    method: metodo,
    headers,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(10_000),
  });
  if (!respuesta.ok) {
    const error = respuestaErrorSchema.safeParse(await respuesta.json().catch(() => null));
    throw new ErrorApi(
      respuesta.status,
      error.data?.error.mensaje ?? 'No se pudo completar la operación.',
    );
  }
  // `204`: sin cuerpo.
  if (respuesta.status === 204) return undefined as T;
  return ((await respuesta.json()) as { datos: T }).datos;
}

export const listarRoles = () => pedir<Rol[]>('GET', '/roles');
export const crearRol = (r: { codigo: string; nombre: string }) => pedir<Rol>('POST', '/roles', r);
export const editarRol = (
  id: string,
  cambios: { nombre?: string; activo?: boolean },
  version: string,
) => pedir<Rol>('PATCH', `/roles/${id}`, cambios, version);
export const permisosDeRol = (id: string) => pedir<PermisoDeRol[]>('GET', `/roles/${id}/permisos`);
/** `version`: la del rol, que cubre sus permisos. */
export const guardarPermisos = (id: string, permisos: PermisoEntrada[], version: string) =>
  pedir<PermisoDeRol[]>('PUT', `/roles/${id}/permisos`, { permisos }, version);
export const catalogoDePermisos = () => pedir<Catalogo>('GET', '/permisos/catalogo');
export const listarUsuarios = () => pedir<UsuarioListado[]>('GET', '/usuarios');
/** `version`: la del usuario, que cubre sus roles. */
export const asignarRoles = (usuarioId: string, rolIds: string[], version: string) =>
  pedir<{ rolIds: string[] }>('PUT', `/usuarios/${usuarioId}/roles`, { rolIds }, version);
