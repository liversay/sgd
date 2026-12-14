import type { Transaccion } from '../bitacora/puertos.js';
import type { EventoGuardado } from '../../dominio/bitacora/verificacion.js';

export type SelloFila = {
  id: number;
  generadoEn: Date;
  ultimoBitacoraId: number;
  ultimoHash: string;
  notificados: string[];
};

export type FiltroSellos = { generadoDesde?: Date; generadoHasta?: Date };

/** Puerto de salida: lectura de la cadena y sellos diarios (docs/04 §3.5, BR-72, BR-75). */
export interface RepositorioAuditoria {
  /** Hasta `limite` eventos con id mayor que `despuesDeId`, en orden de id. */
  leerLote(despuesDeId: number, limite: number): Promise<EventoGuardado[]>;
  eventoPorId(id: number): Promise<{ id: number; hash: string } | null>;

  /** Toma el candado de la bitácora hasta el `COMMIT`: nadie añade eventos mientras se sella. */
  bloquearBitacoraTx(tx: Transaccion): Promise<void>;
  ultimoEventoTx(tx: Transaccion): Promise<{ id: number; hash: string } | null>;
  selloEntreTx(tx: Transaccion, desde: Date, hasta: Date): Promise<SelloFila | null>;
  insertarSelloTx(tx: Transaccion, sello: Omit<SelloFila, 'id'>): Promise<number>;
  /** Usuarios activos con `AUDITORIA · VERIFICAR` (BR-75). */
  usuariosQueVerificanTx(tx: Transaccion): Promise<string[]>;
  avisarSelloTx(
    tx: Transaccion,
    avisos: { id: string; usuarioId: string; selloId: number; creadaEn: Date }[],
  ): Promise<void>;

  listarSellos(filtro: FiltroSellos): Promise<SelloFila[]>;
  selloPorId(id: number): Promise<SelloFila | null>;
}
