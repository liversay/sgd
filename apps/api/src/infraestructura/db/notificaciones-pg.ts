import { and, desc, eq, type SQL } from 'drizzle-orm';
import type {
  FiltroNotificaciones,
  NotificacionFila,
  RepositorioNotificaciones,
} from '../../aplicacion/notificaciones/puertos.js';
import type { Conexion } from './conexion.js';
import { documento, etapa, flujo, notificacion, tipoDocumento } from './esquema.js';

export class RepositorioNotificacionesPg implements RepositorioNotificaciones {
  constructor(private readonly db: Conexion) {}

  private async filas(donde: SQL | undefined, tope?: number): Promise<NotificacionFila[]> {
    const consulta = this.db
      .select({
        id: notificacion.id,
        tipo: notificacion.tipo,
        leida: notificacion.leida,
        selloId: notificacion.selloId,
        creadaEn: notificacion.creadaEn,
        documentoId: documento.id,
        numero: documento.numero,
        categoria: documento.categoria,
        etapaId: etapa.id,
        orden: etapa.orden,
        nombreEtapa: etapa.nombre,
        tipoCodigo: tipoDocumento.codigo,
      })
      .from(notificacion)
      .leftJoin(documento, eq(documento.id, notificacion.documentoId))
      .leftJoin(etapa, eq(etapa.id, notificacion.etapaId))
      .leftJoin(flujo, eq(flujo.id, etapa.flujoId))
      .leftJoin(tipoDocumento, eq(tipoDocumento.id, flujo.tipoDocumentoId))
      .where(donde)
      .orderBy(desc(notificacion.creadaEn), desc(notificacion.id));
    const r = await (tope ? consulta.limit(tope) : consulta);
    return r.map((f) => ({
      id: f.id,
      tipo: f.tipo,
      leida: f.leida,
      selloId: f.selloId,
      creadaEn: f.creadaEn,
      documento:
        f.documentoId && f.numero && f.categoria
          ? { id: f.documentoId, numero: f.numero, categoria: f.categoria }
          : null,
      etapa: f.etapaId
        ? {
            id: f.etapaId,
            orden: f.orden!,
            nombre: f.nombreEtapa!,
            tipoDocumentoCodigo: f.tipoCodigo ?? '',
          }
        : null,
    }));
  }

  listar(usuarioId: string, filtro: FiltroNotificaciones, tope: number) {
    return this.filas(
      and(
        eq(notificacion.usuarioId, usuarioId),
        filtro.leida === undefined ? undefined : eq(notificacion.leida, filtro.leida),
        filtro.tipo ? eq(notificacion.tipo, filtro.tipo) : undefined,
      ),
      tope,
    );
  }

  noLeidas(usuarioId: string) {
    return this.filas(and(eq(notificacion.usuarioId, usuarioId), eq(notificacion.leida, false)));
  }

  async marcarLeida(id: string, usuarioId: string): Promise<boolean> {
    const r = await this.db
      .update(notificacion)
      .set({ leida: true })
      .where(and(eq(notificacion.id, id), eq(notificacion.usuarioId, usuarioId)))
      .returning({ id: notificacion.id });
    return r.length > 0;
  }

  async marcarTodasLeidas(usuarioId: string): Promise<number> {
    const r = await this.db
      .update(notificacion)
      .set({ leida: true })
      .where(and(eq(notificacion.usuarioId, usuarioId), eq(notificacion.leida, false)))
      .returning({ id: notificacion.id });
    return r.length;
  }
}
