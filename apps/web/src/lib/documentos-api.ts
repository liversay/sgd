import type { CategoriaDocumento, TipoDatoCampo } from '@sgd/shared';
import { respuestaErrorSchema } from '@sgd/shared';
import { ErrorApi, pedir } from './seguridad-api';
import type { Opcion } from './tipos-api';

export type TipoRegistro = {
  id: string;
  codigo: string;
  nombre: string;
  categoria: CategoriaDocumento;
  confidencialPorDefecto: boolean;
};
export type CampoBase = {
  clave: string;
  etiqueta: string;
  tipoDato: TipoDatoCampo;
  obligatorio: boolean;
};
export type CampoAdicional = {
  id: string;
  clave: string;
  etiqueta: string;
  tipoDato: TipoDatoCampo;
  obligatorio: boolean;
  orden: number;
  opciones: Opcion[] | null;
  ayuda: string | null;
};
export type EsquemaFormulario = {
  tipo: TipoRegistro & { tieneReglasExtraccion: boolean };
  camposBase: CampoBase[];
  camposAdicionales: CampoAdicional[];
};
export type PdfOrigen = { nombre: string; sha256: string; firma: string };
export type ResultadoExtraccion = {
  valores: Record<string, unknown> & { datosExtra?: Record<string, unknown> };
  camposNoEncontrados: string[];
  pdfOrigen: PdfOrigen;
  advertencias: string[];
};
export type DocumentoRegistrado = { id: string; numero: string };
export type EntradaRegistro = {
  tipoDocumentoId: string;
  remitente: string;
  destinatario: string;
  asunto: string;
  descripcion: string;
  datosExtra: Record<string, unknown>;
  confidencial: boolean;
  pdfOrigen?: PdfOrigen;
};

/** Los tipos activos de la categoría que quien registra puede elegir (docs/05 §5.10). */
export const listarTiposRegistro = (categoria: CategoriaDocumento) =>
  pedir<TipoRegistro[]>('GET', `/tipos-documento?categoria=${categoria}&activo=true`);

export const esquemaFormulario = (tipoId: string) =>
  pedir<EsquemaFormulario>('GET', `/tipos-documento/${tipoId}/esquema-formulario`);

/** Paso 1 del registro desde PDF: el servidor lee el PDF en memoria y no guarda nada (BR-06). */
export async function extraerDePdf(tipoId: string, archivo: File): Promise<ResultadoExtraccion> {
  const form = new FormData();
  form.set('tipoDocumentoId', tipoId);
  form.set('archivo', archivo);
  const respuesta = await fetch('/api/v1/documentos/administrativos/extraer', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  const cuerpo: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    const error = respuestaErrorSchema.safeParse(cuerpo);
    throw new ErrorApi(respuesta.status, error.data?.error.mensaje ?? 'No se pudo leer el PDF.');
  }
  const { datos, advertencias } = cuerpo as {
    datos: Omit<ResultadoExtraccion, 'advertencias'>;
    advertencias: string[];
  };
  return { ...datos, advertencias };
}

export async function registrarAdministrativo(
  entrada: EntradaRegistro,
): Promise<{ documento: DocumentoRegistrado; advertencias: string[] }> {
  const respuesta = await fetch('/api/v1/documentos/administrativos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entrada),
    signal: AbortSignal.timeout(15_000),
  });
  const cuerpo: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    const error = respuestaErrorSchema.safeParse(cuerpo);
    const detalle = error.data?.error.detalles?.[0];
    throw new ErrorApi(
      respuesta.status,
      detalle ? detalle.mensaje : (error.data?.error.mensaje ?? 'No se pudo registrar.'),
    );
  }
  const { datos, advertencias } = cuerpo as {
    datos: DocumentoRegistrado;
    advertencias: string[];
  };
  return { documento: datos, advertencias };
}
