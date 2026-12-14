import { MIN_COMENTARIO_TRAMITE } from '@sgd/shared';

/** Los datos del documento que una etapa puede exigir (BR-20, BR-33). */
export type DatosDelDocumento = {
  remitente: string | null;
  destinatario: string | null;
  asunto: string | null;
  monto: string | null;
  terceroId: string | null;
  subtipoDocumentoId: string | null;
  descripcion: string | null;
  fechaVencimiento: string | null;
  datosExtra: Readonly<Record<string, unknown>>;
};

/** El valor de una clave de `camposRequeridos`: columna base (BR-20) o campo adicional. */
export function valorDeCampo(doc: DatosDelDocumento, clave: string): unknown {
  switch (clave) {
    case 'remitente':
      return doc.remitente;
    case 'destinatario':
      return doc.destinatario;
    case 'asunto':
      return doc.asunto;
    case 'monto':
      return doc.monto;
    case 'tercero_id':
      return doc.terceroId;
    case 'subtipo_documento_id':
      return doc.subtipoDocumentoId;
    case 'descripcion':
      return doc.descripcion;
    case 'fecha_vencimiento':
      return doc.fechaVencimiento;
    default:
      return doc.datosExtra[clave];
  }
}

const vacio = (v: unknown) =>
  v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/** La primera clave requerida por la etapa que el documento no tiene, o `null` (BR-33). */
export function primerCampoFaltante(
  doc: DatosDelDocumento,
  camposRequeridos: readonly string[],
): string | null {
  return camposRequeridos.find((clave) => vacio(valorDeCampo(doc, clave))) ?? null;
}

export type Comentario =
  { ok: true; texto: string } | { ok: false; codigo: 'requerido' | 'muy_corto' };

/** Toda acción de trámite exige un comentario de al menos 20 caracteres, sin contar espacios de los extremos (BR-33). */
export function validarComentario(entrada: unknown): Comentario {
  const texto = typeof entrada === 'string' ? entrada.trim() : '';
  if (!texto) return { ok: false, codigo: 'requerido' };
  if (texto.length < MIN_COMENTARIO_TRAMITE) return { ok: false, codigo: 'muy_corto' };
  return { ok: true, texto };
}
