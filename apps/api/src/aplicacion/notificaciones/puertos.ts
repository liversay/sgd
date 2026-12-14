import type { CategoriaDocumento, TipoNotificacion } from '@sgd/shared';

export type FiltroNotificaciones = {
  leida?: boolean;
  tipo?: TipoNotificacion;
};

/** Un aviso con el documento resumido y la etapa, si los tiene (docs/05 §5.15). */
export type NotificacionFila = {
  id: string;
  tipo: TipoNotificacion;
  leida: boolean;
  creadaEn: Date;
  documento: { id: string; numero: string; categoria: CategoriaDocumento } | null;
  /** Solo en `SELLO_BITACORA`. */
  selloId: number | null;
  /** Solo en `CONFIG_FLUJO`: la etapa afectada y el tipo de documento de su flujo. */
  etapa: { id: string; orden: number; nombre: string; tipoDocumentoCodigo: string } | null;
};

/** Puerto de salida: los avisos de un usuario (BR-48). Cada uno ve solo los suyos. */
export interface RepositorioNotificaciones {
  /** Las más recientes primero; el tope acota lo que se lee antes de filtrar por visibilidad. */
  listar(
    usuarioId: string,
    filtro: FiltroNotificaciones,
    tope: number,
  ): Promise<NotificacionFila[]>;
  /** No leídas del usuario, sin contar las de documentos que ya no puede ver. */
  noLeidas(usuarioId: string): Promise<NotificacionFila[]>;
  /** `false` si el aviso no existe o no es del usuario. */
  marcarLeida(id: string, usuarioId: string): Promise<boolean>;
  marcarTodasLeidas(usuarioId: string): Promise<number>;
}
