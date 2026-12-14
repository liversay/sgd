/** Catálogo de tipos de documento (docs/03 BR-10 a BR-24; docs/04 §3.1). */
export const CLASES_VALOR = ['ORDEN_COMPRA', 'COBRO', 'CONTRATO', 'OTRO'] as const;
export const TIPOS_DATO_CAMPO = [
  'texto',
  'texto_largo',
  'numero',
  'decimal',
  'fecha',
  'booleano',
  'lista',
  'lista_multiple',
] as const;
/** Columnas de los campos base: ninguna clave de campo adicional puede coincidir (BR-20). */
export const CLAVES_CAMPOS_BASE = [
  'remitente',
  'destinatario',
  'asunto',
  'monto',
  'tercero_id',
  'subtipo_documento_id',
  'descripcion',
  'fecha_vencimiento',
] as const;

/** Cómo se relaciona un documento con un expediente (BR-95). */
export const RELACIONES_EXPEDIENTE = ['PRINCIPAL', 'ANEXO', 'RESPUESTA', 'REFERENCIA'] as const;
export type RelacionExpediente = (typeof RELACIONES_EXPEDIENTE)[number];

export type ClaseValor = (typeof CLASES_VALOR)[number];
export type TipoDatoCampo = (typeof TIPOS_DATO_CAMPO)[number];

/** Motivos de las acciones de tramitación (BR-34, BR-35, BR-51). */
export const TIPOS_MOTIVO = ['RECHAZO', 'DEVOLUCION', 'ANULACION'] as const;
export type TipoMotivo = (typeof TIPOS_MOTIVO)[number];

/** Campos base que admiten regla de extracción desde un PDF, por categoría (BR-13, BR-14, BR-25). */
export const CAMPOS_BASE_EXTRAIBLES = {
  ADMINISTRATIVO: ['remitente', 'destinatario', 'asunto', 'descripcion'],
  VALOR: ['monto', 'tercero_id', 'fecha_vencimiento', 'descripcion'],
} as const;

/** Estados del documento (BR-32 a BR-40). El documento nace `EN_TRAMITE`; no hay un estado previo. */
export const ESTADOS_DOCUMENTO = [
  'EN_TRAMITE',
  'DEVUELTO',
  'FINALIZADO',
  'RECHAZADO',
  'ARCHIVADO',
  'ANULADO',
] as const;
export type EstadoDocumento = (typeof ESTADOS_DOCUMENTO)[number];

/** Semáforo del plazo por oficina (BR-47). */
export const SEMAFOROS = ['EN_TIEMPO', 'POR_VENCER', 'VENCIDO'] as const;
export type Semaforo = (typeof SEMAFOROS)[number];

/** Tipos de aviso que recibe un usuario (BR-48, BR-75). */
export const TIPOS_NOTIFICACION = [
  'ASIGNADO',
  'POR_VENCER',
  'VENCIDO',
  'DEVUELTO',
  'FINALIZADO',
  'RECHAZADO',
  'ANULADO',
  'SELLO_BITACORA',
  'CONFIG_FLUJO',
] as const;
export type TipoNotificacion = (typeof TIPOS_NOTIFICACION)[number];

/** Acciones de tramitación que genera un movimiento (BR-39). */
export const ACCIONES_TRAMITE = [
  'REGISTRAR',
  'APROBAR',
  'RECHAZAR',
  'DEVOLVER',
  'REENVIAR',
  'REASIGNAR',
  'ARCHIVAR',
  'ANULAR',
] as const;
export type AccionTramite = (typeof ACCIONES_TRAMITE)[number];
/** Todo comentario de una acción de trámite lleva al menos estos caracteres (BR-33). */
export const MIN_COMENTARIO_TRAMITE = 20;
