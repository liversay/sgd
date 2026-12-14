import {
  RELACIONES_EXPEDIENTE,
  type CategoriaDocumento,
  type RelacionExpediente,
} from '@sgd/shared';
import { ErrorApi, pedir } from './seguridad-api';

export { RELACIONES_EXPEDIENTE };
export type { RelacionExpediente };

export type Expediente = {
  id: string;
  codigo: string;
  titulo: string;
  descripcion: string | null;
  activo: boolean;
  creadoEn: string;
  /** Versión del expediente; cubre también sus vínculos con documentos. */
  actualizadoEn: string;
};

export type DocumentoDeExpediente = {
  id: string;
  numero: string;
  categoria: CategoriaDocumento;
  tipo: { id: string; codigo: string; nombre: string };
  asunto?: string | null;
  estado: string;
  relacion: RelacionExpediente;
  activo: boolean;
};

export type DetalleExpediente = Expediente & {
  documentos: DocumentoDeExpediente[];
  documentosOcultos: number;
};

export type FiltroExpedientes = { q?: string; codigo?: string; numeroDocumento?: string };

export async function listarExpedientes(
  filtro: FiltroExpedientes,
  pagina: number,
): Promise<{ datos: Expediente[]; paginacion: { totalPaginas: number; pagina: number } }> {
  const p = new URLSearchParams({ pagina: String(pagina), tamano: '25' });
  for (const [k, v] of Object.entries(filtro)) if (v && v.trim()) p.set(k, v.trim());
  const r = await fetch(`/api/v1/expedientes?${p}`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) {
    const e = (await r.json().catch(() => null)) as { error?: { mensaje?: string } } | null;
    throw new ErrorApi(r.status, e?.error?.mensaje ?? 'No se pudieron consultar los expedientes.');
  }
  return r.json() as never;
}

export const rutaExportacionExpedientes = (filtro: FiltroExpedientes) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(filtro)) if (v && v.trim()) p.set(k, v.trim());
  return `/api/v1/expedientes/exportar?${p}`;
};
export const detalleExpediente = (id: string) =>
  pedir<DetalleExpediente>('GET', `/expedientes/${id}?incluirDesvinculados=true`);
export const crearExpediente = (c: { titulo: string; descripcion?: string }) =>
  pedir<Expediente>('POST', '/expedientes', c);
export const editarExpediente = (id: string, c: Record<string, unknown>, version: string) =>
  pedir<Expediente>('PATCH', `/expedientes/${id}`, c, version);
export const vincularDocumento = (id: string, documentoId: string, relacion: RelacionExpediente) =>
  pedir<unknown>('POST', `/expedientes/${id}/documentos`, { documentoId, relacion });
export const cambiarVinculo = (
  id: string,
  documentoId: string,
  c: { relacion?: RelacionExpediente; activo?: boolean },
  version: string,
) => pedir<unknown>('PATCH', `/expedientes/${id}/documentos/${documentoId}`, c, version);
