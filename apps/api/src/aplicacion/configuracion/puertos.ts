import type { ConVersion } from '../concurrencia.js';
import type { TipoMotivo } from '@sgd/shared';
import type { Transaccion } from '../bitacora/puertos.js';

export type FeriadoFila = { id: string; fecha: string; descripcion: string; activo: boolean };
export type MotivoFila = {
  id: string;
  tipo: TipoMotivo;
  codigo: string;
  descripcion: string;
  activo: boolean;
};
export type ParametroFila = {
  clave: string;
  valor: string | number;
  descripcion: string;
  actualizadoEn: Date;
  actualizadoPor: string | null;
};
export type FiltroFeriados = { anio?: number; activo?: boolean };
export type FiltroMotivos = { tipo?: TipoMotivo; activo?: boolean; q?: string };

/** Puerto de salida: feriados, motivos y parámetros (docs/04 §3.4). Nunca borra (BR-50). */
export interface RepositorioConfiguracion {
  listarFeriados(filtro: FiltroFeriados): Promise<ConVersion<FeriadoFila>[]>;
  feriadoPorId(id: string): Promise<ConVersion<FeriadoFila> | null>;
  feriadoTx(tx: Transaccion, id: string): Promise<FeriadoFila | null>;
  existeFecha(tx: Transaccion, fecha: string, exceptoId?: string): Promise<boolean>;
  crearFeriado(tx: Transaccion, feriado: FeriadoFila, actorId: string): Promise<void>;
  actualizarFeriado(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<FeriadoFila, 'id'>>,
    actorId: string,
  ): Promise<void>;

  listarMotivos(filtro: FiltroMotivos): Promise<ConVersion<MotivoFila>[]>;
  motivoTx(tx: Transaccion, id: string): Promise<MotivoFila | null>;
  existeMotivo(tx: Transaccion, tipo: TipoMotivo, codigo: string): Promise<boolean>;
  crearMotivo(tx: Transaccion, motivo: MotivoFila, actorId: string): Promise<void>;
  actualizarMotivo(
    tx: Transaccion,
    id: string,
    cambios: Partial<Pick<MotivoFila, 'descripcion' | 'activo'>>,
    actorId: string,
  ): Promise<void>;

  listarParametros(): Promise<ParametroFila[]>;
  parametroPorClave(clave: string): Promise<ParametroFila | null>;
  parametroTx(tx: Transaccion, clave: string): Promise<ParametroFila | null>;
  actualizarParametro(
    tx: Transaccion,
    clave: string,
    valor: string | number,
    actorId: string,
  ): Promise<void>;
}
