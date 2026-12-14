import type { CategoriaDocumento, ClaseValor, TipoDatoCampo } from '@sgd/shared';
import { pedir } from './seguridad-api';

export type TipoDocumento = {
  id: string;
  categoria: CategoriaDocumento;
  codigo: string;
  claseValor: ClaseValor | null;
  nombre: string;
  descripcion: string | null;
  confidencialPorDefecto: boolean;
  activo: boolean;
  actualizadoEn: string;
};
export type Subtipo = {
  id: string;
  tipoDocumentoId: string;
  codigo: string;
  nombre: string;
  activo: boolean;
  actualizadoEn: string;
};
export type Opcion = { valor: string; etiqueta: string };
export type CampoDefinicion = {
  id: string;
  tipoDocumentoId: string;
  clave: string;
  etiqueta: string;
  tipoDato: TipoDatoCampo;
  obligatorio: boolean;
  orden: number;
  opciones: Opcion[] | null;
  validacion: { min?: number; max?: number; longitudMax?: number; regex?: string } | null;
  ayuda: string | null;
  activo: boolean;
  actualizadoEn: string;
};
export type NuevoTipo = {
  categoria: CategoriaDocumento;
  codigo: string;
  nombre: string;
  descripcion?: string;
  confidencialPorDefecto: boolean;
  claseValor?: ClaseValor;
};
export type NuevoCampo = {
  clave: string;
  etiqueta: string;
  tipoDato: TipoDatoCampo;
  obligatorio: boolean;
  opciones?: Opcion[];
  ayuda?: string;
};

export const listarTipos = () => pedir<TipoDocumento[]>('GET', '/tipos-documento');
export const crearTipo = (t: NuevoTipo) => pedir<TipoDocumento>('POST', '/tipos-documento', t);
export const editarTipo = (
  id: string,
  cambios: { nombre?: string; confidencialPorDefecto?: boolean; activo?: boolean },
  version: string,
) => pedir<TipoDocumento>('PATCH', `/tipos-documento/${id}`, cambios, version);

export const listarSubtipos = (tipoId: string) =>
  pedir<Subtipo[]>('GET', `/tipos-documento/${tipoId}/subtipos`);
export const crearSubtipo = (tipoId: string, s: { codigo: string; nombre: string }) =>
  pedir<Subtipo>('POST', `/tipos-documento/${tipoId}/subtipos`, s);
export const editarSubtipo = (
  tipoId: string,
  id: string,
  cambios: { activo?: boolean },
  version: string,
) => pedir<Subtipo>('PATCH', `/tipos-documento/${tipoId}/subtipos/${id}`, cambios, version);

export const listarCampos = (tipoId: string) =>
  pedir<CampoDefinicion[]>('GET', `/tipos-documento/${tipoId}/campos?activo=todos`);
export const crearCampo = (tipoId: string, c: NuevoCampo) =>
  pedir<CampoDefinicion>('POST', `/tipos-documento/${tipoId}/campos`, c);
export const editarCampo = (
  tipoId: string,
  id: string,
  cambios: { etiqueta?: string; obligatorio?: boolean; activo?: boolean },
  version: string,
) => pedir<CampoDefinicion>('PATCH', `/tipos-documento/${tipoId}/campos/${id}`, cambios, version);
/** `version`: la del tipo, que cubre el orden de sus campos. */
export const reordenarCampos = (tipoId: string, orden: string[], version: string) =>
  pedir<CampoDefinicion[]>('PUT', `/tipos-documento/${tipoId}/campos/orden`, { orden }, version);

export type ReglaExtraccion = {
  id: string;
  tipoDocumentoId: string;
  campo: string;
  metodo: 'ETIQUETA' | 'PATRON';
  etiqueta: string | null;
  patron: string | null;
  activo: boolean;
  actualizadoEn: string;
};
export type NuevaRegla = {
  campo: string;
  metodo: 'ETIQUETA' | 'PATRON';
  etiqueta?: string;
  patron?: string;
};

export const listarReglas = (tipoId: string) =>
  pedir<ReglaExtraccion[]>('GET', `/tipos-documento/${tipoId}/reglas-extraccion?activo=todos`);
export const crearRegla = (tipoId: string, r: NuevaRegla) =>
  pedir<ReglaExtraccion>('POST', `/tipos-documento/${tipoId}/reglas-extraccion`, r);
export const editarRegla = (
  tipoId: string,
  id: string,
  cambios: { activo?: boolean },
  version: string,
) =>
  pedir<ReglaExtraccion>(
    'PATCH',
    `/tipos-documento/${tipoId}/reglas-extraccion/${id}`,
    cambios,
    version,
  );
