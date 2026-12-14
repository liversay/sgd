import type { CategoriaDocumento, EstadoDocumento, Semaforo, TipoNotificacion } from '@sgd/shared';
import { ErrorApi, pedir } from './seguridad-api';

const segmento = (c: CategoriaDocumento) => (c === 'VALOR' ? 'valor' : 'administrativos');

export type FiltroConsulta = {
  numero?: string;
  q?: string;
  estado?: EstadoDocumento | '';
  semaforo?: Semaforo | '';
};

export type FilaConsulta = {
  id: string;
  numero: string;
  categoria: CategoriaDocumento;
  tipo: { id: string; codigo: string; nombre: string };
  asunto?: string | null;
  remitente?: string | null;
  tercero?: { id: string; razonSocial: string } | null;
  monto?: string | null;
  estado: EstadoDocumento;
  confidencial: boolean;
  etapaActual: { id: string; orden: number; nombre: string } | null;
  areaActual: { codigo: string; nombre: string } | null;
  responsable: { id: string; nombreCompleto: string } | null;
  oficinaVenceEn: string | null;
  semaforo: Semaforo | null;
  creadoEn: string;
};

export type PaginaConsulta = {
  datos: FilaConsulta[];
  paginacion: { pagina: number; tamano: number; total: number; totalPaginas: number };
};

export type ElementoLineaTiempo = {
  ocurridoEn: string;
  clase: 'MOVIMIENTO' | 'EDICION' | 'EXPEDIENTE';
  accion: string;
  usuario: { id: string; nombreCompleto: string } | null;
  etapa: { orden: number; nombre: string } | null;
  area: { codigo: string; nombre: string } | null;
  motivo: { descripcion: string } | null;
  comentario: string | null;
  expediente?: { codigo: string; relacion: string };
};

export type Seguimiento = {
  documento: { id: string; numero: string; categoria: CategoriaDocumento };
  estado: EstadoDocumento;
  etapa: { id: string; orden: number; nombre: string } | null;
  areaActual: { codigo: string; nombre: string } | null;
  conElRegistrador: boolean;
  responsables: { id: string; nombreCompleto: string }[];
  oficinaVenceEn: string | null;
  semaforo: Semaforo | null;
  tiempoEnOficina: { diasHabiles: number; plazoDias: number; porcentaje: number } | null;
  pasada: number;
  recorrido: { orden: number; nombre: string; estado: string }[];
};

export type Notificacion = {
  id: string;
  tipo: TipoNotificacion;
  leida: boolean;
  creadaEn: string;
  documento?: { id: string; numero: string; categoria: CategoriaDocumento } | null;
  configuracion?: { tipoDocumento: string; etapa: { orden: number; nombre: string } };
};

export function parametros(filtro: FiltroConsulta, pagina: number): string {
  const p = new URLSearchParams({ pagina: String(pagina), tamano: '25' });
  for (const [k, v] of Object.entries(filtro))
    if (v && String(v).trim()) p.set(k, String(v).trim());
  return p.toString();
}

export async function consultarDocumentos(
  categoria: CategoriaDocumento,
  filtro: FiltroConsulta,
  pagina: number,
): Promise<PaginaConsulta> {
  const r = await fetch(`/api/v1/documentos/${segmento(categoria)}?${parametros(filtro, pagina)}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) {
    const e = (await r.json().catch(() => null)) as { error?: { mensaje?: string } } | null;
    throw new ErrorApi(r.status, e?.error?.mensaje ?? 'No se pudo consultar.');
  }
  return (await r.json()) as PaginaConsulta;
}

/** La exportación respeta los mismos filtros; el navegador descarga el CSV. */
export const rutaExportacion = (categoria: CategoriaDocumento, filtro: FiltroConsulta) =>
  `/api/v1/documentos/${segmento(categoria)}/exportar?${parametros(filtro, 1)}`;

export const seguimientoDe = (categoria: CategoriaDocumento, id: string) =>
  pedir<Seguimiento>('GET', `/documentos/${segmento(categoria)}/${id}/seguimiento`);
export const lineaDeTiempo = (categoria: CategoriaDocumento, id: string) =>
  pedir<ElementoLineaTiempo[]>('GET', `/documentos/${segmento(categoria)}/${id}/linea-tiempo`);

export const listarNotificaciones = (soloNoLeidas: boolean) =>
  pedir<Notificacion[]>('GET', `/notificaciones${soloNoLeidas ? '?leida=false' : ''}`);
export const conteoNoLeidas = () =>
  pedir<{ total: number }>('GET', '/notificaciones/no-leidas/conteo');
export const marcarLeida = (id: string) => pedir<void>('POST', `/notificaciones/${id}/leer`);
export const marcarTodasLeidas = () => pedir<void>('POST', '/notificaciones/leer-todas');
