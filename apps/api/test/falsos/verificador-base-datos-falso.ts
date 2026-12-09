import type { VerificadorBaseDatos } from '../../src/aplicacion/salud/verificador-base-datos.js';

export class VerificadorBaseDatosFalso implements VerificadorBaseDatos {
  private constructor(readonly verificar: () => Promise<void>) {}

  static disponible() {
    return new VerificadorBaseDatosFalso(() => Promise.resolve());
  }

  static caida(error = new Error('conexión rechazada')) {
    return new VerificadorBaseDatosFalso(() => Promise.reject(error));
  }

  /** La base acepta la conexión pero nunca contesta. */
  static colgada() {
    return new VerificadorBaseDatosFalso(() => new Promise<void>(() => {}));
  }
}
