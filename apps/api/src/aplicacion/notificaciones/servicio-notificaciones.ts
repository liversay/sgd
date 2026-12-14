import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { ActorDocumento, ServicioDocumentos } from '../documentos/servicio-documentos.js';
import { ErrorNoEncontrado } from '../errores.js';
import type {
  FiltroNotificaciones,
  NotificacionFila,
  RepositorioNotificaciones,
} from './puertos.js';

/** Tope de avisos que se leen antes de filtrar los de documentos que ya no se pueden ver. */
export const TOPE_NOTIFICACIONES = 500;

export type DependenciasNotificaciones = {
  repositorio: RepositorioNotificaciones;
  /** El detalle de un documento: falla con `ErrorNoEncontrado` si el usuario no puede verlo (BR-62). */
  detalleVisible: ServicioDocumentos['detalle'];
};

/** docs/05 §5.15. Un aviso de un documento que dejó de ser visible se omite en vez de filtrar su número. */
export function crearServicioNotificaciones({
  repositorio,
  detalleVisible,
}: DependenciasNotificaciones) {
  async function visibles(
    filas: NotificacionFila[],
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<NotificacionFila[]> {
    const salida: NotificacionFila[] = [];
    // Un mismo documento genera varios avisos: se consulta una vez.
    const memo = new Map<string, boolean>();
    for (const f of filas) {
      if (f.documento) {
        let ok = memo.get(f.documento.id);
        if (ok === undefined) {
          try {
            await detalleVisible(f.documento.id, f.documento.categoria, actor, permisos);
            ok = true;
          } catch (error) {
            if (!(error instanceof ErrorNoEncontrado)) throw error;
            ok = false;
          }
          memo.set(f.documento.id, ok);
        }
        if (!ok) continue;
      }
      salida.push(f);
    }
    return salida;
  }

  return {
    async listar(actor: ActorDocumento, permisos: PermisosEfectivos, filtro: FiltroNotificaciones) {
      const filas = await repositorio.listar(actor.usuarioId, filtro, TOPE_NOTIFICACIONES);
      return visibles(filas, actor, permisos);
    },
    async conteoNoLeidas(actor: ActorDocumento, permisos: PermisosEfectivos): Promise<number> {
      return (await visibles(await repositorio.noLeidas(actor.usuarioId), actor, permisos)).length;
    },
    async leer(id: string, usuarioId: string): Promise<void> {
      if (!(await repositorio.marcarLeida(id, usuarioId)))
        throw new ErrorNoEncontrado('La notificación no existe.');
    },
    leerTodas: (usuarioId: string) => repositorio.marcarTodasLeidas(usuarioId),
  };
}
export type ServicioNotificaciones = ReturnType<typeof crearServicioNotificaciones>;
