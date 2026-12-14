/**
 * Lo que cambia entre las dos categorías de documento (BR-10, BR-13, BR-14): qué campos se
 * aceptan al registrar y al editar, y los campos base del formulario dinámico (docs/05 §6.7).
 */
export const CAMPOS_REGISTRO_VALOR = [
  'tipoDocumentoId',
  'subtipoDocumentoId',
  'monto',
  'terceroId',
  'tercero',
  'fechaVencimiento',
  'descripcion',
  'datosExtra',
  'confidencial',
  'pdfOrigen',
  'numero', // se ignora: lo asigna el sistema (BR-02)
];
export const CAMPOS_EDITABLES_VALOR = [
  'subtipoDocumentoId',
  'monto',
  'terceroId',
  'fechaVencimiento',
  'descripcion',
  'datosExtra',
  'confidencial',
];
export const CAMPOS_REGISTRO = [
  'tipoDocumentoId',
  'remitente',
  'destinatario',
  'asunto',
  'descripcion',
  'datosExtra',
  'confidencial',
  'pdfOrigen',
  'numero', // se ignora: lo asigna el sistema (BR-02)
];
export const CAMPOS_EDITABLES = [
  'remitente',
  'destinatario',
  'asunto',
  'descripcion',
  'datosExtra',
  'confidencial',
];
/** Columnas base de texto del documento administrativo, con su tope (docs/04 §3.2). */
export const TEXTOS_BASE = [
  { campo: 'remitente', etiqueta: 'El remitente (de)', max: 200 },
  { campo: 'destinatario', etiqueta: 'El destinatario (para)', max: 200 },
  { campo: 'asunto', etiqueta: 'El asunto', max: 300 },
  { campo: 'descripcion', etiqueta: 'La descripción', max: 20_000 },
] as const;

export const BASE_ADMINISTRATIVO = [
  { clave: 'remitente', etiqueta: 'De', tipoDato: 'texto', obligatorio: true, regla: 'BR-13' },
  {
    clave: 'destinatario',
    etiqueta: 'Para',
    tipoDato: 'texto',
    obligatorio: true,
    regla: 'BR-13',
  },
  { clave: 'asunto', etiqueta: 'Asunto', tipoDato: 'texto', obligatorio: true, regla: 'BR-13' },
  {
    clave: 'descripcion',
    etiqueta: 'Descripción',
    tipoDato: 'texto_largo',
    obligatorio: true,
    regla: 'BR-13',
  },
];
export const BASE_VALOR = [
  {
    clave: 'subtipoDocumentoId',
    etiqueta: 'Subtipo',
    tipoDato: 'lista',
    obligatorio: true,
    regla: 'BR-14',
  },
  {
    clave: 'monto',
    etiqueta: 'Monto (B/.)',
    tipoDato: 'decimal',
    obligatorio: true,
    validacion: { min: 0.01, decimales: 2 },
    regla: 'BR-16',
  },
  {
    clave: 'terceroId',
    etiqueta: 'Proveedor / acreedor',
    tipoDato: 'lista',
    obligatorio: true,
    regla: 'BR-17',
  },
  {
    clave: 'fechaVencimiento',
    etiqueta: 'Fecha de vencimiento',
    tipoDato: 'fecha',
    obligatorio: false,
    regla: 'BR-14',
  },
  {
    clave: 'descripcion',
    etiqueta: 'Descripción',
    tipoDato: 'texto_largo',
    obligatorio: true,
    regla: 'BR-14',
  },
];
