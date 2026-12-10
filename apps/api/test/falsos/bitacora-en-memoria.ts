import type {
  Bitacora,
  ContextoAuditoria,
  EventoNuevo,
  Transaccion,
  UnidadDeTrabajo,
} from '../../src/aplicacion/bitacora/puertos.js';

export type Registro = { evento: EventoNuevo; contexto: ContextoAuditoria };

/** Unidad de trabajo y bitácora a la vez: los eventos solo quedan si la transacción termina bien. */
export class BitacoraEnMemoria implements Bitacora, UnidadDeTrabajo {
  readonly registros: Registro[] = [];
  /** Si se asigna, `registrar` falla con este error. */
  fallo: Error | null = null;
  private readonly abiertas = new Map<Transaccion, Registro[]>();

  async ejecutar<T>(trabajo: (tx: Transaccion) => Promise<T>): Promise<T> {
    const tx = {} as Transaccion;
    const pendientes: Registro[] = [];
    this.abiertas.set(tx, pendientes);
    try {
      const resultado = await trabajo(tx);
      this.registros.push(...pendientes);
      return resultado;
    } finally {
      this.abiertas.delete(tx);
    }
  }

  /** `tx` es una transacción de esta unidad de trabajo que sigue abierta. */
  estaAbierta(tx: Transaccion): boolean {
    return this.abiertas.has(tx);
  }

  registrar(tx: Transaccion, evento: EventoNuevo, contexto: ContextoAuditoria): Promise<void> {
    const pendientes = this.abiertas.get(tx);
    if (!pendientes) return Promise.reject(new Error('No hay una transacción abierta'));
    if (this.fallo) return Promise.reject(this.fallo);
    pendientes.push(structuredClone({ evento, contexto }));
    return Promise.resolve();
  }
}
