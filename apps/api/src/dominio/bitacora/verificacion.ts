import { calcularHash, HASH_INICIAL } from './cadena.js';
import type { EventoSellable } from './evento.js';

/** Un evento tal como está guardado, con su lugar en la cadena. */
export type EventoGuardado = EventoSellable & {
  id: number;
  hashAnterior: string;
  hash: string;
};

export type EventoInvalido = {
  id: number;
  hashAlmacenado: string;
  hashCalculado: string;
};

/**
 * Recorre la cadena en orden de id y se detiene en el primer evento que no encaja (BR-72, BR-73):
 * o su `hash_anterior` no es el hash del evento previo (falta uno o se cambió el orden), o su hash
 * no es el que sale de recalcularlo.
 */
export class VerificadorDeCadena {
  private anterior = HASH_INICIAL;
  verificados = 0;
  ultimoId: number | null = null;
  primerInvalido: EventoInvalido | null = null;

  /** `false` cuando ya hay un evento inválido: no hace falta seguir. */
  agregar(e: EventoGuardado): boolean {
    if (this.primerInvalido) return false;
    const calculado = calcularHash(this.anterior, e);
    if (e.hashAnterior !== this.anterior || e.hash !== calculado) {
      this.primerInvalido = { id: e.id, hashAlmacenado: e.hash, hashCalculado: calculado };
      return false;
    }
    this.anterior = e.hash;
    this.verificados += 1;
    this.ultimoId = e.id;
    return true;
  }
}
