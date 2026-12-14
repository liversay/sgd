import type { ConVersion } from '../concurrencia.js';
import type { Transaccion } from '../bitacora/puertos.js';

export type UsuarioFila = {
  id: string;
  correo: string;
  nombreCompleto: string;
  cargo: string | null;
  areaId: string | null;
  activo: boolean;
  debeCambiarContrasena: boolean;
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
  rolIds: string[];
};
export type FiltroUsuarios = {
  areaId?: string;
  rolId?: string;
  activo?: boolean;
  /** `true`: con un bloqueo vigente; `false`: sin él. */
  bloqueado?: boolean;
  q?: string;
};
export type CuentaNueva = {
  id: string;
  cuentaId: string;
  correo: string;
  nombreCompleto: string;
  cargo: string | null;
  areaId: string | null;
  hashContrasena: string;
};

/** Oficina propia y oficinas que jefatura el usuario (docs/05 §5.1). */
export type ContextoDeUsuario = {
  area: { id: string; codigo: string; nombre: string } | null;
  esJefeDe: string[];
};

/** Puerto de salida: contraseñas (hash de Better Auth) y generación de temporales. */
export interface Credenciales {
  /** Contraseña temporal aleatoria y su hash. */
  temporal(): Promise<{ contrasena: string; hash: string }>;
  hashear(contrasena: string): Promise<string>;
  verificar(hash: string, contrasena: string): Promise<boolean>;
}

/** Puerto de salida: administración de usuarios (docs/05 §5.13, docs/06 §2.3). Nunca borra (BR-50). */
export interface RepositorioAdministracionUsuarios {
  listar(filtro: FiltroUsuarios, ahora: Date): Promise<ConVersion<UsuarioFila>[]>;
  porId(id: string): Promise<ConVersion<UsuarioFila> | null>;
  porIdTx(tx: Transaccion, id: string): Promise<UsuarioFila | null>;
  correoExiste(tx: Transaccion, correo: string): Promise<boolean>;
  areaActivaExiste(tx: Transaccion, areaId: string): Promise<boolean>;
  /** ¿Es el jefe de alguna oficina activa? */
  esJefeDeAreaActiva(tx: Transaccion, usuarioId: string): Promise<boolean>;
  crearCuenta(tx: Transaccion, cuenta: CuentaNueva, actorId: string): Promise<void>;
  actualizarPerfil(
    tx: Transaccion,
    id: string,
    cambios: {
      nombreCompleto?: string;
      cargo?: string | null;
      areaId?: string | null;
      activo?: boolean;
    },
    actorId: string,
  ): Promise<void>;
  desbloquear(tx: Transaccion, id: string, actorId: string): Promise<void>;
  hashDeContrasena(tx: Transaccion, id: string): Promise<string | null>;
  fijarContrasena(
    tx: Transaccion,
    id: string,
    hash: string,
    debeCambiar: boolean,
    actorId: string,
  ): Promise<void>;
  /** Borra las sesiones del usuario, salvo `exceptoSesionId`. */
  revocarSesiones(tx: Transaccion, id: string, exceptoSesionId?: string): Promise<void>;
  contextoDe(usuarioId: string): Promise<ContextoDeUsuario>;
}
