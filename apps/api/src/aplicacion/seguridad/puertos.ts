import type { ConVersion } from '../concurrencia.js';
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

import type { AlcanceOficina, PermisoEntrada } from '@sgd/shared';
import type { PermisoGuardado } from '../../dominio/seguridad/diferencias-permisos.js';
import type { Transaccion } from '../bitacora/puertos.js';

export type RolFila = { id: string; codigo: string; nombre: string; activo: boolean };
export type AsignacionFila = { rolId: string; codigo: string; activo: boolean };
export type UsuarioListado = {
  id: string;
  nombreCompleto: string;
  cargo: string | null;
  activo: boolean;
  rolIds: string[];
};

/** Puerto de salida: roles, permisos y asignaciones (docs/06 §3, §8.8). Nunca borra (BR-50). */
export interface RepositorioSeguridad {
  /** Serializa las mutaciones de seguridad hasta el `COMMIT` (una sola clave global). */
  tomarCandado(tx: Transaccion): Promise<void>;

  listarRoles(): Promise<ConVersion<RolFila>[]>;
  permisosDeRol(rolId: string, incluirInactivos: boolean): Promise<PermisoGuardado[] | null>;
  listarUsuarios(): Promise<UsuarioListado[]>;

  rolPorId(tx: Transaccion, id: string): Promise<RolFila | null>;
  rolesPorIds(tx: Transaccion, ids: string[]): Promise<RolFila[]>;
  existeCodigoDeRol(tx: Transaccion, codigo: string): Promise<boolean>;
  crearRol(tx: Transaccion, rol: RolFila, actorId: string): Promise<void>;
  actualizarRol(
    tx: Transaccion,
    id: string,
    cambios: { nombre?: string; activo?: boolean },
    actorId: string,
  ): Promise<void>;

  permisosGuardados(tx: Transaccion, rolId: string): Promise<PermisoGuardado[]>;
  tipoDocumentoExiste(tx: Transaccion, id: string): Promise<boolean>;
  insertarPermiso(
    tx: Transaccion,
    id: string,
    rolId: string,
    permiso: PermisoEntrada,
    actorId: string,
  ): Promise<void>;
  cambiarPermiso(
    tx: Transaccion,
    id: string,
    cambios: { activo?: boolean; alcanceOficina?: AlcanceOficina },
    actorId: string,
  ): Promise<void>;

  usuarioExiste(tx: Transaccion, usuarioId: string): Promise<boolean>;
  asignaciones(tx: Transaccion, usuarioId: string): Promise<AsignacionFila[]>;
  insertarAsignacion(
    tx: Transaccion,
    usuarioId: string,
    rolId: string,
    actorId: string,
  ): Promise<void>;
  cambiarAsignacion(
    tx: Transaccion,
    usuarioId: string,
    rolId: string,
    activo: boolean,
    actorId: string,
  ): Promise<void>;

  /** Usuarios activos con `SEGURIDAD · CONFIGURAR`, alcance *todos* y `TODAS` (docs/06 §8.8). */
  contarAdministradores(tx: Transaccion): Promise<number>;
}
