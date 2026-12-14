import type { Transaccion } from '../bitacora/puertos.js';
import type { ConVersion } from '../concurrencia.js';

export type AreaFila = {
  id: string;
  codigo: string;
  nombre: string;
  areaPadreId: string | null;
  jefeUsuarioId: string | null;
  activo: boolean;
};
export type UsuarioDeArea = {
  id: string;
  nombreCompleto: string;
  cargo: string | null;
  activo: boolean;
};

export type TerceroFila = {
  id: string;
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
  correo: string | null;
  telefono: string | null;
  activo: boolean;
};
export type FiltroTerceros = { identificacion?: string; q?: string; activo?: boolean };

/** Puerto de salida: oficinas y terceros (docs/04 §3.4, BR-17, BR-42). Nunca borra (BR-50). */
export interface RepositorioCatalogos {
  listarAreas(): Promise<ConVersion<AreaFila>[]>;
  detalleDeArea(
    id: string,
  ): Promise<{ area: ConVersion<AreaFila>; usuarios: UsuarioDeArea[] } | null>;
  listarAreasTx(tx: Transaccion): Promise<AreaFila[]>;
  existeCodigoDeArea(tx: Transaccion, codigo: string): Promise<boolean>;
  usuarioActivoExiste(tx: Transaccion, usuarioId: string): Promise<boolean>;
  crearArea(tx: Transaccion, area: AreaFila, actorId: string): Promise<void>;
  actualizarArea(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<AreaFila, 'id' | 'codigo'>>,
    actorId: string,
  ): Promise<void>;

  listarTerceros(filtro: FiltroTerceros): Promise<ConVersion<TerceroFila>[]>;
  terceroPorId(id: string): Promise<ConVersion<TerceroFila> | null>;
  terceroTx(tx: Transaccion, id: string): Promise<TerceroFila | null>;
  /** Tercero activo con esa identificación fiscal, o `null` (lo usa la extracción desde PDF). */
  terceroActivoPorIdentificacion(identificacion: string): Promise<TerceroFila | null>;
  existeIdentificacion(
    tx: Transaccion,
    identificacion: string,
    exceptoId?: string,
  ): Promise<boolean>;
  crearTercero(tx: Transaccion, tercero: TerceroFila, actorId: string): Promise<void>;
  actualizarTercero(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<TerceroFila, 'id'>>,
    actorId: string,
  ): Promise<void>;
}
