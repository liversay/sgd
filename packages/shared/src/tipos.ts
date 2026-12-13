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

export type ClaseValor = (typeof CLASES_VALOR)[number];
export type TipoDatoCampo = (typeof TIPOS_DATO_CAMPO)[number];

/** Motivos de las acciones de tramitación (BR-34, BR-35, BR-51). */
export const TIPOS_MOTIVO = ['RECHAZO', 'DEVOLUCION', 'ANULACION'] as const;
export type TipoMotivo = (typeof TIPOS_MOTIVO)[number];
