import type { PermisoEfectivo } from '@sgd/shared';

export type RolResumen = { id: string; codigo: string; nombre: string };

export type AccesoDeUsuario = { roles: RolResumen[]; permisos: PermisoEfectivo[] };

/**
 * Puerto de salida: roles y permisos efectivos de un usuario, calculados en cada petición
 * (sin caché): unión de los permisos activos de los roles activos con asignación activa (BR-60).
 */
export interface RepositorioPermisos {
  efectivosDe(usuarioId: string): Promise<AccesoDeUsuario>;
}
