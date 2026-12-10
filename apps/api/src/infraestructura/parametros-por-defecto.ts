import type { Parametros } from '../aplicacion/autenticacion/puertos.js';

/** Valores iniciales de BR-90 hasta que los parámetros se lean de la base de datos. */
export class ParametrosPorDefecto implements Parametros {
  loginMaxIntentos(): Promise<number> {
    return Promise.resolve(5);
  }

  loginBloqueoMinutos(): Promise<number> {
    return Promise.resolve(15);
  }
}
