import type { Reloj } from '../../src/aplicacion/autenticacion/puertos.js';

export class RelojFalso implements Reloj {
  constructor(private instante: Date) {}

  ahora(): Date {
    return this.instante;
  }

  fijar(instante: Date): void {
    this.instante = instante;
  }
}
