import type { ConVersion } from '../concurrencia.js';
import type { Transaccion } from '../bitacora/puertos.js';

export type MetodoExtraccion = 'ETIQUETA' | 'PATRON';
export type ReglaFila = {
  id: string;
  tipoDocumentoId: string;
  campo: string;
  metodo: MetodoExtraccion;
  etiqueta: string | null;
  patron: string | null;
  activo: boolean;
};

/** Puerto de salida: reglas de extracción por tipo (docs/04 §3.1, BR-25). Nunca borra (BR-50). */
export interface RepositorioReglas {
  listar(tipoId: string, incluirInactivas: boolean): Promise<ConVersion<ReglaFila>[]>;
  porIdTx(tx: Transaccion, tipoId: string, reglaId: string): Promise<ReglaFila | null>;
  porId(tipoId: string, reglaId: string): Promise<ConVersion<ReglaFila> | null>;
  existeCampoTx(tx: Transaccion, tipoId: string, campo: string): Promise<boolean>;
  crear(tx: Transaccion, regla: ReglaFila, actorId: string): Promise<void>;
  actualizar(
    tx: Transaccion,
    id: string,
    cambios: Partial<Pick<ReglaFila, 'metodo' | 'etiqueta' | 'patron' | 'activo'>>,
    actorId: string,
  ): Promise<void>;
}

/** Puerto de salida: lee el texto de un PDF **en memoria**; no guarda el archivo (BR-06). */
export interface ExtractorPdf {
  /** Texto seleccionable del PDF; falla si los bytes no son un PDF legible. */
  leerTexto(bytes: Uint8Array): Promise<string>;
  sha256(bytes: Uint8Array): string;
}

export type DatosPdfOrigen = {
  nombre: string;
  sha256: string;
  usuarioId: string;
};

/** Puerto de salida: firma del servidor sobre el PDF de origen (API-10). */
export interface FirmadorPdfOrigen {
  firmar(datos: DatosPdfOrigen, emitidoEn: Date): string;
  /** `true` si la firma es del servidor para esos datos y no tiene más de 2 horas. */
  verificar(datos: DatosPdfOrigen, firma: string, ahora: Date): boolean;
}
