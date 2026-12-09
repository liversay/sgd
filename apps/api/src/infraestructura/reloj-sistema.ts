import type { Reloj } from '../aplicacion/autenticacion/puertos.js';

export class RelojSistema implements Reloj {
  ahora(): Date {
    return new Date();
  }
}
