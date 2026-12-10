import type { PerfilUsuario } from '../aplicacion/autenticacion/puertos.js';

/** Quién hace la petición (docs/06 §2.2). #16 agrega oficina, jefaturas y permisos. */
export type ContextoUsuario = { usuarioId: string };

// Las fija el middleware `sesion` en todo `/api/v1` salvo `salud`.
declare module 'hono' {
  interface ContextVariableMap {
    usuario: ContextoUsuario;
    /** El perfil que el middleware ya leyó, para no consultarlo otra vez. */
    perfil: PerfilUsuario;
  }
}
