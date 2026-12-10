import type { Parametros } from '../../src/aplicacion/autenticacion/puertos.js';

export class ParametrosEnMemoria implements Parametros {
  constructor(
    private readonly valores: { loginMaxIntentos: number; loginBloqueoMinutos: number } = {
      loginMaxIntentos: 5,
      loginBloqueoMinutos: 15,
    },
  ) {}

  loginMaxIntentos(): Promise<number> {
    return Promise.resolve(this.valores.loginMaxIntentos);
  }

  loginBloqueoMinutos(): Promise<number> {
    return Promise.resolve(this.valores.loginBloqueoMinutos);
  }
}
