import type { CategoriaDocumento, EstadoDocumento, Semaforo } from '@sgd/shared';
import { pedir } from './seguridad-api';

export type VistaBandeja = 'propia' | 'devueltos' | 'oficina';
export type AccionTramite =
  'aprobar' | 'rechazar' | 'devolver' | 'reenviar' | 'reasignar' | 'archivar' | 'anular';

export type ElementoBandeja = {
  id: string;
  numero: string;
  categoria: CategoriaDocumento;
  tipo: { id: string; codigo: string; nombre: string };
  asunto?: string | null;
  tercero?: { id: string; razonSocial: string } | null;
  monto?: string | null;
  estado: EstadoDocumento;
  etapaActual: { id: string; orden: number; nombre: string } | null;
  areaActual: { codigo: string; nombre: string } | null;
  responsable: { id: string; nombreCompleto: string } | null;
  oficinaIngresoEn: string | null;
  oficinaVenceEn: string | null;
  semaforo: Semaforo | null;
};

export type DocumentoTramite = {
  id: string;
  numero: string;
  categoria: CategoriaDocumento;
  tipo: { codigo: string; nombre: string };
  estado: EstadoDocumento;
  etapaActual: { id: string; orden: number; nombre: string } | null;
  areaActual: { codigo: string; nombre: string } | null;
  responsable: { id: string; nombreCompleto: string } | null;
  oficinaVenceEn: string | null;
  semaforo: Semaforo | null;
  descripcion: string;
  asunto?: string | null;
  accionesDisponibles: string[];
};

export type Motivo = { id: string; codigo: string; descripcion: string };
export type DestinoDevolucion = { id: string; orden: number; nombre: string };
export type Reasignable = { id: string; nombreCompleto: string; areaCodigo: string | null };

const segmento = (c: CategoriaDocumento) => (c === 'VALOR' ? 'valor' : 'administrativos');

export const listarBandeja = (categoria: CategoriaDocumento, vista: VistaBandeja) =>
  pedir<ElementoBandeja[]>(
    'GET',
    vista === 'devueltos'
      ? `/bandejas/${segmento(categoria)}/devueltos`
      : `/bandejas/${segmento(categoria)}${vista === 'oficina' ? '?vista=oficina' : ''}`,
  );

export const documentoDeTramite = (categoria: CategoriaDocumento, id: string) =>
  pedir<DocumentoTramite>('GET', `/documentos/${segmento(categoria)}/${id}`);

export const hacerAccion = (
  categoria: CategoriaDocumento,
  id: string,
  accion: AccionTramite,
  cuerpo: Record<string, unknown>,
) =>
  pedir<{ documento: DocumentoTramite }>(
    'POST',
    `/documentos/${segmento(categoria)}/${id}/acciones/${accion}`,
    cuerpo,
  );

export const motivosActivos = (tipo: 'RECHAZO' | 'DEVOLUCION' | 'ANULACION') =>
  pedir<Motivo[]>('GET', `/motivos?tipo=${tipo}&activo=true`);

export const destinosDeDevolucion = (categoria: CategoriaDocumento, id: string) =>
  pedir<DestinoDevolucion[]>('GET', `/documentos/${segmento(categoria)}/${id}/destinos-devolucion`);

export const reasignables = (categoria: CategoriaDocumento, id: string) =>
  pedir<Reasignable[]>('GET', `/documentos/${segmento(categoria)}/${id}/reasignables`);

export type ResumenBandeja = {
  total: number;
  porSemaforo: Record<Semaforo, number>;
  devueltos: number;
};
export type ResumenBandejas = Partial<Record<'administrativos' | 'valor', ResumenBandeja>>;

export const resumenDeBandejas = () => pedir<ResumenBandejas>('GET', '/bandejas/resumen');
