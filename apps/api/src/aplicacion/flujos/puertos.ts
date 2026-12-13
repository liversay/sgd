import type { Transaccion } from '../bitacora/puertos.js';

export type EtapaConfig = {
  id: string;
  orden: number;
  nombre: string;
  areaId: string;
  rolId: string;
  requiereComentario: boolean;
  camposRequeridos: string[];
  esAdicional: boolean;
};
export type UmbralConfig = { id: string; etapaId: string; montoDesde: string };

/** Una versión de un flujo, con sus etapas ordenadas y sus umbrales (BR-30, BR-31, BR-38). */
export type FlujoConfig = {
  id: string;
  tipoDocumentoId: string;
  version: number;
  vigente: boolean;
  creadoEn: Date;
  creadoPor: string | null;
  etapas: EtapaConfig[];
  umbrales: UmbralConfig[];
};
export type VersionDeFlujo = Omit<FlujoConfig, 'etapas' | 'umbrales'>;

export type AreaRef = { id: string; codigo: string; nombre: string; activo: boolean };
export type RolRef = { id: string; codigo: string; nombre: string };

/** Puerto de salida: versiones de flujo (docs/04 §3.3). Nunca borra (BR-31, BR-50). */
export interface RepositorioFlujos {
  listarVersiones(tipoId: string): Promise<VersionDeFlujo[]>;
  flujoPorId(id: string): Promise<FlujoConfig | null>;
  vigente(tipoId: string): Promise<FlujoConfig | null>;
  /** Bloquea el tipo y devuelve la última versión publicada (0 si no hay), para numerar sin carreras. */
  ultimaVersionTx(tx: Transaccion, tipoId: string): Promise<number>;
  retirarVigenteTx(tx: Transaccion, tipoId: string): Promise<void>;
  crearTx(tx: Transaccion, flujo: FlujoConfig, actorId: string): Promise<void>;
  oficinasPorId(ids: string[]): Promise<AreaRef[]>;
  rolesPorId(ids: string[]): Promise<RolRef[]>;
  /** Usuarios activos de la oficina que tienen el rol (BR-43). */
  contarUsuariosActivos(areaId: string, rolId: string): Promise<number>;
  /** Códigos de los tipos cuyo flujo vigente usa la oficina (BR-43). */
  tiposQueUsanOficina(areaId: string): Promise<string[]>;
}
