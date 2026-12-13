import { respuestaErrorSchema, type PermisoEntrada, type CombinacionValida } from '@sgd/shared';

export type Rol = { id: string; codigo: string; nombre: string; activo: boolean };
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

export async function pedir<T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
  const respuesta = await fetch(`/api/v1${ruta}`, {
    method: metodo,
    headers: cuerpo === undefined ? undefined : { 'Content-Type': 'application/json' },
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
export const editarRol = (id: string, cambios: { nombre?: string; activo?: boolean }) =>
  pedir<Rol>('PATCH', `/roles/${id}`, cambios);
export const permisosDeRol = (id: string) => pedir<PermisoDeRol[]>('GET', `/roles/${id}/permisos`);
export const guardarPermisos = (id: string, permisos: PermisoEntrada[]) =>
  pedir<PermisoDeRol[]>('PUT', `/roles/${id}/permisos`, { permisos });
export const catalogoDePermisos = () => pedir<Catalogo>('GET', '/permisos/catalogo');
export const listarUsuarios = () => pedir<UsuarioListado[]>('GET', '/usuarios');
export const asignarRoles = (usuarioId: string, rolIds: string[]) =>
  pedir<{ rolIds: string[] }>('PUT', `/usuarios/${usuarioId}/roles`, { rolIds });
