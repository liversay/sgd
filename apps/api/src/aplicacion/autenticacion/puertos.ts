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
