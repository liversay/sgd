import type { CategoriaDocumento, EstadoDocumento, Semaforo } from '@sgd/shared';
import type { Transaccion } from '../bitacora/puertos.js';

export type EtapaFlujo = {
  id: string;
  orden: number;
  nombre: string;
  areaId: string;
  rolId: string;
  esAdicional: boolean;
};
/** Versión vigente de un flujo con sus etapas ordenadas y sus umbrales (BR-30, BR-38). */
export type FlujoVigente = {
  id: string;
  version: number;
  etapas: EtapaFlujo[];
  umbrales: { etapaId: string; montoDesde: string }[];
};

export type DocumentoFila = {
  id: string;
  numero: string;
  anio: number;
  correlativo: number;
  categoria: CategoriaDocumento;
  tipoDocumentoId: string;
  subtipoDocumentoId: string | null;
  remitente: string | null;
  destinatario: string | null;
  asunto: string | null;
  monto: string | null;
  terceroId: string | null;
  fechaVencimiento: string | null;
  descripcion: string;
  datosExtra: Record<string, unknown>;
  confidencial: boolean;
  pdfOrigenNombre: string | null;
  pdfOrigenSha256: string | null;
  areaOrigenId: string;
  areaActualId: string | null;
  responsableUsuarioId: string | null;
  estado: EstadoDocumento;
  flujoId: string | null;
  etapaActualId: string | null;
  oficinaIngresoEn: Date | null;
  oficinaVenceEn: Date | null;
  semaforo: Semaforo | null;
  creadoEn: Date;
  creadoPor: string;
  actualizadoEn: Date;
  actualizadoPor: string;
};

export type Ref = { id: string; codigo: string; nombre: string };

/** El documento con los datos de las tablas que referencia, para el detalle (docs/05 §4.1). */
export type DocumentoDetalle = DocumentoFila & {
  tipo: Ref & { claseValor: string | null };
  subtipo: Ref | null;
  tercero: {
    id: string;
    tipoIdentificacion: string;
    identificacion: string;
    razonSocial: string;
  } | null;
  areaOrigen: Ref;
  areaActual: Ref | null;
  flujo: { id: string; version: number } | null;
  etapaActual:
    | (Pick<EtapaFlujo, 'id' | 'orden' | 'nombre' | 'areaId' | 'rolId'> & {
        area: Ref;
        rol: Ref;
      })
    | null;
  responsable: { id: string; nombreCompleto: string } | null;
  creadoPorUsuario: { id: string; nombreCompleto: string };
  actualizadoPorUsuario: { id: string; nombreCompleto: string };
};

export type MovimientoNuevo = {
  id: string;
  documentoId: string;
  etapaId: string | null;
  areaId: string | null;
  accion: 'REGISTRAR';
  estadoAnterior: EstadoDocumento | null;
  estadoNuevo: EstadoDocumento;
  usuarioId: string;
  ocurridoEn: Date;
};

export type Duplicado = {
  id: string;
  numero: string;
  motivo: 'DATOS' | 'PDF';
  confidencial: boolean;
  creadoPor: string;
};

export type CambiosDocumento = Partial<
  Pick<
    DocumentoFila,
    | 'remitente'
    | 'destinatario'
    | 'asunto'
    | 'descripcion'
    | 'datosExtra'
    | 'confidencial'
    | 'subtipoDocumentoId'
    | 'monto'
    | 'terceroId'
    | 'fechaVencimiento'
  >
>;

/** Puerto de salida: documentos, su correlativo y sus movimientos (docs/04 §3.2). Nunca borra (BR-50). */
export interface RepositorioDocumentos {
  flujoVigenteTx(tx: Transaccion, tipoId: string): Promise<FlujoVigente | null>;
  /** Incrementa y devuelve el último correlativo del año; crea la fila si no existe (BR-02). */
  siguienteCorrelativoTx(tx: Transaccion, anio: number): Promise<number>;
  crearTx(tx: Transaccion, documento: DocumentoFila): Promise<void>;
  insertarMovimientoTx(tx: Transaccion, movimiento: MovimientoNuevo): Promise<void>;
  /** Documentos del mismo tipo, remitente y asunto desde `desde`, o con el mismo hash (BR-07). */
  buscarDuplicados(criterio: {
    tipoDocumentoId?: string;
    remitente?: string;
    asunto?: string;
    terceroId?: string;
    monto?: string;
    sha256?: string | null;
    desde: Date;
  }): Promise<Duplicado[]>;
  detalle(id: string): Promise<DocumentoDetalle | null>;
  detalleTx(tx: Transaccion, id: string): Promise<DocumentoDetalle | null>;
  /** ¿Tiene el usuario algún movimiento sobre el documento? (BR-62). */
  actuoSobre(documentoId: string, usuarioId: string): Promise<boolean>;
  /** ¿Pasó el documento por la oficina, según sus movimientos? (BR-65). */
  pasoPorOficina(documentoId: string, areaId: string): Promise<boolean>;
  actualizarTx(
    tx: Transaccion,
    id: string,
    cambios: CambiosDocumento,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
}
