import type { ConVersion } from '../concurrencia.js';
import type { CategoriaDocumento, ClaseValor, TipoDatoCampo } from '@sgd/shared';
import type { Transaccion } from '../bitacora/puertos.js';

export type TipoFila = {
  id: string;
  categoria: CategoriaDocumento;
  codigo: string;
  claseValor: ClaseValor | null;
  nombre: string;
  descripcion: string | null;
  confidencialPorDefecto: boolean;
  activo: boolean;
};
export type SubtipoFila = {
  id: string;
  tipoDocumentoId: string;
  codigo: string;
  nombre: string;
  activo: boolean;
};
export type Opcion = { valor: string; etiqueta: string };
export type ValidacionCampo = {
  min?: number;
  max?: number;
  longitudMax?: number;
  regex?: string;
};
export type CampoFila = {
  id: string;
  tipoDocumentoId: string;
  clave: string;
  etiqueta: string;
  tipoDato: TipoDatoCampo;
  obligatorio: boolean;
  orden: number;
  opciones: Opcion[] | null;
  validacion: ValidacionCampo | null;
  ayuda: string | null;
  activo: boolean;
};
export type FiltroTipos = {
  categoria?: CategoriaDocumento;
  claseValor?: ClaseValor;
  activo?: boolean;
  q?: string;
};

/** Puerto de salida: tipos, subtipos y campos adicionales (docs/04 §3.1). Nunca borra (BR-21, BR-50). */
export interface RepositorioTipos {
  listarTipos(filtro: FiltroTipos): Promise<ConVersion<TipoFila>[]>;
  tipoPorId(id: string): Promise<ConVersion<TipoFila> | null>;
  tipoTx(tx: Transaccion, id: string): Promise<TipoFila | null>;
  existeCodigoDeTipo(tx: Transaccion, codigo: string): Promise<boolean>;
  crearTipo(tx: Transaccion, tipo: TipoFila, actorId: string): Promise<void>;
  actualizarTipo(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<TipoFila, 'id' | 'categoria' | 'codigo'>>,
    actorId: string,
  ): Promise<void>;

  listarSubtipos(tipoId: string): Promise<ConVersion<SubtipoFila>[]>;
  subtipoTx(tx: Transaccion, tipoId: string, subtipoId: string): Promise<SubtipoFila | null>;
  existeCodigoDeSubtipo(tx: Transaccion, tipoId: string, codigo: string): Promise<boolean>;
  crearSubtipo(tx: Transaccion, subtipo: SubtipoFila, actorId: string): Promise<void>;
  actualizarSubtipo(
    tx: Transaccion,
    id: string,
    cambios: Partial<Pick<SubtipoFila, 'nombre' | 'activo'>>,
    actorId: string,
  ): Promise<void>;

  /** Ordenados por `orden` y, a igual orden, por creación. */
  listarCampos(tipoId: string, incluirInactivos: boolean): Promise<ConVersion<CampoFila>[]>;
  camposTx(tx: Transaccion, tipoId: string): Promise<CampoFila[]>;
  crearCampo(tx: Transaccion, campo: CampoFila, actorId: string): Promise<void>;
  actualizarCampo(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<CampoFila, 'id' | 'tipoDocumentoId' | 'clave' | 'tipoDato'>>,
    actorId: string,
  ): Promise<void>;
}
