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
  /** Campo desactivado que tiene valor en el documento que se corrige (BR-21). */
  soloLectura?: boolean;
};
export type SubtipoRegistro = { id: string; codigo: string; nombre: string };
export type EsquemaFormulario = {
  tipo: TipoRegistro & { tieneReglasExtraccion: boolean };
  camposBase: CampoBase[];
  camposAdicionales: CampoAdicional[];
  subtipos: SubtipoRegistro[];
};
export type TerceroRegistro = {
  id: string;
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
  activo: boolean;
};
export type TerceroNuevo = {
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
};
export type PdfOrigen = { nombre: string; sha256: string; firma: string };
export type ResultadoExtraccion = {
  valores: Record<string, unknown> & { datosExtra?: Record<string, unknown> };
  camposNoEncontrados: string[];
  pdfOrigen: PdfOrigen;
  advertencias: string[];
};
export type DocumentoRegistrado = { id: string; numero: string };
/** Lo que envía el formulario: los campos base de la categoría, los adicionales y el origen. */
export type EntradaRegistro = Record<string, unknown> & {
  tipoDocumentoId: string;
  datosExtra: Record<string, unknown>;
  confidencial: boolean;
  pdfOrigen?: PdfOrigen;
};

const rutaDe = (categoria: CategoriaDocumento) =>
  `/api/v1/documentos/${categoria === 'VALOR' ? 'valor' : 'administrativos'}`;

/** Los tipos activos de la categoría que quien registra puede elegir (docs/05 §5.10). */
export const listarTiposRegistro = (categoria: CategoriaDocumento) =>
  pedir<TipoRegistro[]>('GET', `/tipos-documento?categoria=${categoria}&activo=true`);

/** Los terceros activos que se ofrecen como proveedor/acreedor (BR-17). */
export const listarTercerosActivos = () => pedir<TerceroRegistro[]>('GET', '/terceros?activo=true');

/** Con `documentoId`, el de la corrección de ese documento: suma sus campos inactivos con valor. */
export const esquemaFormulario = (tipoId: string, documentoId?: string) =>
  pedir<EsquemaFormulario>(
    'GET',
    `/tipos-documento/${tipoId}/esquema-formulario${documentoId ? `?documentoId=${documentoId}` : ''}`,
  );

/** Paso 1 del registro desde PDF: el servidor lee el PDF en memoria y no guarda nada (BR-06). */
export async function extraerDePdf(
  categoria: CategoriaDocumento,
  tipoId: string,
  archivo: File,
): Promise<ResultadoExtraccion> {
  const form = new FormData();
  form.set('tipoDocumentoId', tipoId);
  form.set('archivo', archivo);
  const respuesta = await fetch(`${rutaDe(categoria)}/extraer`, {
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

export async function registrarDocumento(
  categoria: CategoriaDocumento,
  entrada: EntradaRegistro,
): Promise<{ documento: DocumentoRegistrado; advertencias: string[] }> {
  const respuesta = await fetch(rutaDe(categoria), {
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

type Persona = { id: string; nombreCompleto: string } | null;
type Oficina = { codigo: string; nombre: string } | null;

/** El documento completo, como lo devuelve `GET /documentos/{cat}/:id` (docs/05 §4). */
export type DocumentoCompleto = {
  id: string;
  numero: string;
  categoria: CategoriaDocumento;
  tipo: { id: string; codigo: string; nombre: string };
  descripcion: string;
  datosExtra: Record<string, unknown>;
  confidencial: boolean;
  pdfOrigenNombre: string | null;
  areaOrigen: Oficina;
  areaActual: Oficina;
  estado: string;
  accionesDisponibles: string[];
  creadoEn: string;
  creadoPor: Persona;
  actualizadoEn: string;
  remitente?: string | null;
  destinatario?: string | null;
  asunto?: string | null;
  subtipo?: { id: string; codigo: string; nombre: string } | null;
  monto?: string | null;
  tercero?: { id: string; razonSocial: string; identificacion?: string } | null;
  fechaVencimiento?: string | null;
  expedientes?: { id: string; codigo: string; titulo: string; relacion: string }[];
};

const segmentoDe = (c: CategoriaDocumento) => (c === 'VALOR' ? 'valor' : 'administrativos');

export const documentoCompleto = (categoria: CategoriaDocumento, id: string) =>
  pedir<DocumentoCompleto>('GET', `/documentos/${segmentoDe(categoria)}/${id}`);

/** Corrige un documento devuelto (BR-52). Solo se envían los campos editables de su categoría. */
export const editarDocumento = (
  categoria: CategoriaDocumento,
  id: string,
  cambios: Record<string, unknown>,
  version: string,
) =>
  pedir<DocumentoCompleto>('PATCH', `/documentos/${segmentoDe(categoria)}/${id}`, cambios, version);
