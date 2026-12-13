import type { PerfilUsuario } from '../aplicacion/autenticacion/puertos.js';
import type { RolResumen } from '../aplicacion/seguridad/puertos.js';
import type { PermisosEfectivos } from '../dominio/seguridad/permisos-efectivos.js';

/** Quién hace la petición (docs/06 §2.2). #16 agrega oficina, jefaturas y permisos. */
export type ContextoUsuario = { usuarioId: string };

// Las fija el middleware `sesion` en todo `/api/v1` salvo `salud`.
declare module 'hono' {
  interface ContextVariableMap {
    usuario: ContextoUsuario;
    /** El perfil que el middleware ya leyó, para no consultarlo otra vez. */
    perfil: PerfilUsuario;
    /** Id de la sesión de Better Auth de esta petición. */
    sesionId: string;
    /** Los fija `requierePermiso` o `soloSesion` (docs/06 §6.1). */
    permisos: PermisosEfectivos;
    roles: RolResumen[];
  }
}
