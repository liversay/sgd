import type {
  AccionTramite,
  CategoriaDocumento,
  ClaseValor,
  EstadoDocumento,
  Semaforo,
  TipoNotificacion,
} from '@sgd/shared';
import type { Transaccion } from '../bitacora/puertos.js';

/** Una etapa con lo que hace falta para validar una aprobación (BR-33). */
export type EtapaDeTramite = {
  id: string;
  orden: number;
  nombre: string;
  areaId: string;
  rolId: string;
  esAdicional: boolean;
  requiereComentario: boolean;
  camposRequeridos: string[];
};

/** La versión del flujo con la que se registró el documento: no cambia aunque salga otra (BR-30). */
export type FlujoDeTramite = {
  id: string;
  etapas: EtapaDeTramite[];
  umbrales: { etapaId: string; montoDesde: string }[];
};

export type MovimientoPrevio = { accion: AccionTramite; usuarioId: string };

export type UsuarioDeTramite = {
  id: string;
  nombreCompleto: string;
  activo: boolean;
  areaId: string | null;
  rolesIds: string[];
};

/** Lo que una acción de trámite cambia en el documento (docs/04 §3.3). */
export type CambioDeTramite = {
  estado: EstadoDocumento;
  areaActualId: string | null;
  responsableUsuarioId: string | null;
  etapaActualId: string | null;
  oficinaIngresoEn: Date | null;
  oficinaVenceEn: Date | null;
  semaforo: Semaforo | null;
};

export type MovimientoDeTramite = {
  id: string;
  documentoId: string;
  etapaId: string | null;
  areaId: string | null;
  accion: AccionTramite;
  etapaDestinoId: string | null;
  usuarioDestinoId: string | null;
  motivoId: string | null;
  estadoAnterior: EstadoDocumento | null;
  estadoNuevo: EstadoDocumento;
  comentario: string | null;
  usuarioId: string;
  ocurridoEn: Date;
  duracionOficinaSeg: number | null;
  vencido: boolean;
};

export type NotificacionNueva = {
  id: string;
  usuarioId: string;
  documentoId: string | null;
  /** La etapa afectada por un aviso `CONFIG_FLUJO`. */
  etapaId?: string | null;
  tipo: TipoNotificacion;
  creadaEn: Date;
};

/** Un documento `EN_TRAMITE` o `DEVUELTO` con lo que el job de plazos necesita (BR-47). */
export type DocumentoEnCurso = {
  id: string;
  categoria: CategoriaDocumento;
  estado: EstadoDocumento;
  areaActualId: string | null;
  areaOrigenId: string;
  etapaId: string | null;
  rolId: string | null;
  responsableUsuarioId: string | null;
  oficinaIngresoEn: Date;
  oficinaVenceEn: Date;
  semaforo: Semaforo | null;
};

/** Una etapa de un flujo vigente que nadie puede atender (BR-43). */
export type EtapaConProblema = {
  etapaId: string;
  orden: number;
  nombre: string;
  tipoCodigo: string;
  areaCodigo: string;
  rolCodigo: string;
  problema: 'OFICINA_INACTIVA' | 'ETAPA_SIN_USUARIOS';
};

export type MovimientoDeLista = {
  id: string;
  accion: AccionTramite;
  ocurridoEn: Date;
  etapa: { orden: number; nombre: string } | null;
  area: { codigo: string; nombre: string } | null;
  etapaDestino: { orden: number; nombre: string } | null;
  usuarioDestino: { id: string; nombreCompleto: string } | null;
  motivo: { id: string; tipo: string; codigo: string; descripcion: string } | null;
  estadoAnterior: EstadoDocumento | null;
  estadoNuevo: EstadoDocumento;
  comentario: string | null;
  usuario: { id: string; nombreCompleto: string };
  duracionOficinaSeg: number | null;
  vencido: boolean;
};

export type EdicionDeLista = {
  ocurridoEn: Date;
  usuario: { id: string; nombreCompleto: string } | null;
  accion: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
};

export type FiltroBandeja = {
  categoria: CategoriaDocumento;
  usuarioId: string;
  areaId: string | null;
  rolesIds: string[];
  /** `devueltos`: los devueltos a la oficina de origen. `oficina`: todo lo de la oficina del jefe. */
  vista: 'propia' | 'devueltos' | 'oficina';
  /** En `devueltos`, ¿puede el usuario editar los de su oficina sin responsable? (BR-41). */
  puedeEditar?: boolean;
  estado?: 'EN_TRAMITE' | 'DEVUELTO';
  semaforo?: Semaforo;
  tipoDocumentoId?: string;
  asignados?: boolean;
  q?: string;
  subtipoDocumentoId?: string;
  terceroId?: string;
  montoMin?: string;
  montoMax?: string;
};

export type ElementoBandeja = {
  id: string;
  numero: string;
  categoria: CategoriaDocumento;
  tipoDocumentoId: string;
  tipo: { id: string; codigo: string; nombre: string };
  asunto: string | null;
  tercero: { id: string; razonSocial: string } | null;
  monto: string | null;
  estado: EstadoDocumento;
  confidencial: boolean;
  etapaActual: { id: string; orden: number; nombre: string } | null;
  areaActual: { id: string; codigo: string; nombre: string } | null;
  areaActualId: string | null;
  areaOrigenId: string;
  responsable: { id: string; nombreCompleto: string } | null;
  oficinaIngresoEn: Date | null;
  oficinaVenceEn: Date | null;
  semaforo: Semaforo | null;
  creadoEn: Date;
  remitente: string | null;
};

/** Filtros de la consulta de documentos (docs/05 §5.2 y §5.3). */
export type FiltroConsulta = {
  categoria: CategoriaDocumento;
  numero?: string;
  tipoDocumentoId?: string;
  estado?: EstadoDocumento;
  semaforo?: Semaforo;
  areaActualId?: string;
  areaOrigenId?: string;
  responsableUsuarioId?: string;
  remitente?: string;
  destinatario?: string;
  asunto?: string;
  creadoDesde?: Date;
  creadoHasta?: Date;
  confidencial?: boolean;
  q?: string;
  subtipoDocumentoId?: string;
  terceroId?: string;
  montoMin?: string;
  montoMax?: string;
  claseValor?: ClaseValor;
  /** Fechas `AAAA-MM-DD`, inclusive. */
  fechaVencimientoDesde?: string;
  fechaVencimientoHasta?: string;
  /** Sin criterios: `-creadoEn`. El repositorio desempata siempre por `numero`. */
  orden?: { campo: CampoOrdenConsulta; descendente: boolean }[];
};

/** Campos por los que se puede ordenar la consulta (docs/05 §5.2 y §5.3). */
export type CampoOrdenConsulta =
  'numero' | 'creadoEn' | 'actualizadoEn' | 'oficinaVenceEn' | 'monto' | 'fechaVencimiento';

/** Puerto de salida del motor de tramitación (docs/04 §3.3). Nunca borra (BR-50). */
export interface RepositorioTramitacion {
  /** Bloquea la fila del documento hasta el `COMMIT`: dos acciones sobre él no se pisan. */
  bloquearTx(tx: Transaccion, documentoId: string): Promise<void>;
  flujoTx(tx: Transaccion, flujoId: string): Promise<FlujoDeTramite | null>;
  /** Movimientos del documento, del más antiguo al más reciente. */
  movimientosTx(tx: Transaccion, documentoId: string): Promise<MovimientoPrevio[]>;
  usuarioTx(tx: Transaccion, usuarioId: string): Promise<UsuarioDeTramite | null>;
  /** Usuarios activos de la oficina con el rol (BR-36, BR-48). */
  usuariosConRolTx(tx: Transaccion, areaId: string, rolId: string): Promise<string[]>;
  /** Usuarios activos de la oficina con un permiso activo de sus roles (BR-41). */
  usuariosConPermisoTx(
    tx: Transaccion,
    areaId: string,
    modulo: string,
    accion: string,
  ): Promise<string[]>;
  jefeDeOficinaTx(tx: Transaccion, areaId: string): Promise<string | null>;
  /**
   * A quién se puede reasignar un documento (BR-41): los usuarios activos con el rol de la etapa,
   * de cualquier oficina, o, sin etapa, los de la oficina de origen con `REGISTRO · EDITAR`.
   */
  candidatosDeReasignacion(
    rolId: string | null,
    areaOrigenId: string,
  ): Promise<{ id: string; nombreCompleto: string; areaCodigo: string | null }[]>;
  jefeDeOficina(areaId: string): Promise<string | null>;
  areasTx(
    tx: Transaccion,
    ids: string[],
  ): Promise<{ id: string; codigo: string; nombre: string }[]>;
  aplicarTx(
    tx: Transaccion,
    documentoId: string,
    cambio: CambioDeTramite,
    actorId: string,
    ahora: Date,
  ): Promise<void>;
  insertarMovimientoTx(tx: Transaccion, movimiento: MovimientoDeTramite): Promise<void>;
  notificarTx(tx: Transaccion, notificaciones: NotificacionNueva[]): Promise<void>;
  /**
   * Un usuario se desactiva: sus documentos a cargo vuelven a la bandeja de la oficina (BR-41).
   * Devuelve los ids de los documentos liberados.
   */
  liberarDeUsuarioTx(
    tx: Transaccion,
    usuarioId: string,
    actorId: string,
    ahora: Date,
  ): Promise<string[]>;
  bandeja(filtro: FiltroBandeja, tope: number): Promise<ElementoBandeja[]>;
  consultar(filtro: FiltroConsulta, tope: number): Promise<ElementoBandeja[]>;

  // Job de plazos (docs/07 §8.4).
  /** Toma el candado del job hasta el `COMMIT`; `false` si otra ejecución lo tiene. */
  tomarCandadoDelJobTx(tx: Transaccion): Promise<boolean>;
  documentosEnCursoTx(tx: Transaccion): Promise<DocumentoEnCurso[]>;
  actualizarPlazoTx(
    tx: Transaccion,
    documentoId: string,
    plazo: { oficinaVenceEn: Date; semaforo: Semaforo },
  ): Promise<void>;
  /** Usuarios activos con un permiso activo de sus roles, de cualquier oficina. */
  usuariosConPermisoGlobalTx(tx: Transaccion, modulo: string, accion: string): Promise<string[]>;
  etapasConProblemaTx(tx: Transaccion): Promise<EtapaConProblema[]>;

  // Seguimiento (docs/05 §5.8).
  flujoPorId(flujoId: string): Promise<FlujoDeTramite | null>;
  movimientosDelDocumento(documentoId: string): Promise<MovimientoDeLista[]>;
  edicionesDelDocumento(documentoId: string): Promise<EdicionDeLista[]>;
  /** Los usuarios activos de la oficina con el rol: quienes responden por la etapa (BR-36). */
  responsablesDeEtapa(
    areaId: string,
    rolId: string,
  ): Promise<{ id: string; nombreCompleto: string }[]>;
  /** Los movimientos previos del documento, para contar las pasadas. */
  accionesDelDocumento(documentoId: string): Promise<AccionTramite[]>;
}
