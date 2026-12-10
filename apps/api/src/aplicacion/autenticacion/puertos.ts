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
  leerEstado(usuarioId: string): Promise<EstadoCuenta | null>;
  /**
   * Guarda `nuevo` solo si el estado guardado sigue siendo `anterior`, en una sola operación
   * atómica. Devuelve `false` si otro cambio llegó antes: hay que volver a leer.
   */
  guardarEstado(usuarioId: string, anterior: EstadoCuenta, nuevo: EstadoCuenta): Promise<boolean>;
}

export type PerfilUsuario = {
  id: string;
  nombreCompleto: string;
  cargo: string | null;
  activo: boolean;
};

/** Puerto de salida: perfil de negocio (`usuario`) de quien hace la petición. */
export interface RepositorioPerfiles {
  buscarPorId(usuarioId: string): Promise<PerfilUsuario | null>;
}
