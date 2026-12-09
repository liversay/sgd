/** Puerto de salida: comprueba que la base de datos está disponible. */
export interface VerificadorBaseDatos {
  /** Rechaza si la base de datos no está disponible. */
  verificar(): Promise<void>;
}
