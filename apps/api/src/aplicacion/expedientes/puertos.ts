import type { CategoriaDocumento, RelacionExpediente } from '@sgd/shared';
import type { Transaccion } from '../bitacora/puertos.js';

export type ExpedienteFila = {
  id: string;
  codigo: string;
  titulo: string;
  descripcion: string | null;
  activo: boolean;
  creadoEn: Date;
  creadoPor: string | null;
  actualizadoEn: Date;
};

export type VinculoFila = {
  expedienteId: string;
  documentoId: string;
  relacion: RelacionExpediente;
  activo: boolean;
};

/** Un vínculo con lo que hace falta para decidir si el usuario puede ver el documento. */
export type VinculoConDocumento = VinculoFila & {
  numero: string;
  categoria: CategoriaDocumento;
};

export type FiltroExpedientes = {
  codigo?: string;
  q?: string;
  numeroDocumento?: string;
  creadoDesde?: Date;
  creadoHasta?: Date;
  activo?: boolean;
};

export type VinculoDeDocumento = {
  expediente: ExpedienteFila;
  relacion: RelacionExpediente;
};

export type EventoDeVinculo = {
  expedienteId: string;
  ocurridoEn: Date;
  usuario: { id: string; nombreCompleto: string } | null;
  accion: string;
  expedienteCodigo: string | null;
  relacion: string | null;
};

export interface RepositorioExpedientes {
  /** Incrementa y devuelve el último correlativo del año; crea la fila si no existe (BR-95). */
  siguienteCorrelativoTx(tx: Transaccion, anio: number): Promise<number>;
  crearTx(tx: Transaccion, expediente: ExpedienteFila): Promise<void>;
  porId(id: string): Promise<ExpedienteFila | null>;
  porIdTx(tx: Transaccion, id: string): Promise<ExpedienteFila | null>;
  actualizarTx(
    tx: Transaccion,
    id: string,
    cambios: Partial<Pick<ExpedienteFila, 'titulo' | 'descripcion' | 'activo'>>,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  listar(filtro: FiltroExpedientes, tope: number): Promise<ExpedienteFila[]>;
  /** Los vínculos del expediente con el número y la categoría de cada documento. */
  vinculosDe(expedienteId: string, incluirInactivos: boolean): Promise<VinculoConDocumento[]>;
  vinculoTx(
    tx: Transaccion,
    expedienteId: string,
    documentoId: string,
  ): Promise<VinculoFila | null>;
  insertarVinculoTx(tx: Transaccion, v: VinculoFila, actorId: string, ahora: Date): Promise<void>;
  actualizarVinculoTx(
    tx: Transaccion,
    expedienteId: string,
    documentoId: string,
    cambios: Partial<Pick<VinculoFila, 'relacion' | 'activo'>>,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  /** Los expedientes (activos o no) en los que está el documento. */
  deDocumento(documentoId: string): Promise<VinculoDeDocumento[]>;
  eventosDeVinculo(documentoId: string): Promise<EventoDeVinculo[]>;
}
