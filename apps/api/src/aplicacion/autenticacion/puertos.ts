import type { Transaccion } from '../bitacora/puertos.js';

/** Puerto de salida: parámetros configurables de la autenticación (BR-90). */
export interface Parametros {
  loginMaxIntentos(): Promise<number>;
  loginBloqueoMinutos(): Promise<number>;
}

/** Puerto de salida: fuente de la hora actual. */
export interface Reloj {
  ahora(): Date;
}

export type EstadoCuenta = { intentosFallidos: number; bloqueadoHasta: Date | null };

/** Cuenta por correo: `perfil` es nulo si el `user` no tiene fila en `usuario`. */
export type CuentaDeAcceso = {
  usuarioId: string;
  perfil: { activo: boolean; estado: EstadoCuenta } | null;
};

/** Puerto de salida: datos de acceso de los usuarios. */
export interface RepositorioUsuarios {
  /** Busca por el correo ya normalizado. */
  buscarPorEmail(email: string): Promise<CuentaDeAcceso | null>;
  /** Lee el estado dentro de `tx` (READ COMMITTED: cada lectura ve lo último confirmado). */
  leerEstado(tx: Transaccion, usuarioId: string): Promise<EstadoCuenta | null>;
  /**
   * Guarda `nuevo` dentro de `tx` solo si el estado guardado sigue siendo `anterior`, en una sola
   * operación atómica. Devuelve `false` si otro cambio llegó antes: hay que volver a leer.
   */
  guardarEstado(
    tx: Transaccion,
    usuarioId: string,
    anterior: EstadoCuenta,
    nuevo: EstadoCuenta,
  ): Promise<boolean>;
}

export type PerfilUsuario = {
  id: string;
  nombreCompleto: string;
  cargo: string | null;
  activo: boolean;
  areaId: string | null;
  /** La contraseña temporal obliga a cambiarla antes de seguir (docs/06 §2.4). */
  debeCambiarContrasena: boolean;
};

/** Puerto de salida: perfil de negocio (`usuario`) de quien hace la petición. */
export interface RepositorioPerfiles {
  buscarPorId(usuarioId: string): Promise<PerfilUsuario | null>;
}
