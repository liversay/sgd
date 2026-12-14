import { and, asc, desc, eq, gte, ilike, lte, or, sql, type SQL } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  EventoDeVinculo,
  ExpedienteFila,
  FiltroExpedientes,
  RepositorioExpedientes,
  VinculoConDocumento,
  VinculoDeDocumento,
  VinculoFila,
} from '../../aplicacion/expedientes/puertos.js';
import type { Conexion } from './conexion.js';
import { bitacora, documento, documentoExpediente, expediente, usuario } from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

const escapar = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

const columnas = {
  id: expediente.id,
  codigo: expediente.codigo,
  titulo: expediente.titulo,
  descripcion: expediente.descripcion,
  activo: expediente.activo,
  creadoEn: expediente.creadoEn,
  creadoPor: expediente.creadoPor,
  actualizadoEn: expediente.actualizadoEn,
};

export class RepositorioExpedientesPg implements RepositorioExpedientes {
  constructor(private readonly db: Conexion) {}

  async siguienteCorrelativoTx(tx: Transaccion, anio: number): Promise<number> {
    // Una sola sentencia atómica: un rollback deshace el incremento y no quedan huecos (BR-95).
    const r = await ejecutorDe(tx).execute<{ ultimo: number }>(
      sql`INSERT INTO secuencia_expediente (anio, ultimo) VALUES (${anio}, 1)
          ON CONFLICT (anio) DO UPDATE SET ultimo = secuencia_expediente.ultimo + 1
          RETURNING ultimo`,
    );
    return Number(r.rows[0]!.ultimo);
  }

  async crearTx(tx: Transaccion, e: ExpedienteFila): Promise<void> {
    await ejecutorDe(tx).insert(expediente).values(e);
  }

  async porId(id: string): Promise<ExpedienteFila | null> {
    const [e] = await this.db.select(columnas).from(expediente).where(eq(expediente.id, id));
    return e ?? null;
  }

  async porIdTx(tx: Transaccion, id: string): Promise<ExpedienteFila | null> {
    const [e] = await ejecutorDe(tx)
      .select(columnas)
      .from(expediente)
      .where(eq(expediente.id, id))
      .for('update');
    return e ?? null;
  }

  async actualizarTx(
    tx: Transaccion,
    id: string,
    cambios: Partial<Pick<ExpedienteFila, 'titulo' | 'descripcion' | 'activo'>>,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(expediente)
      .set({ ...cambios, actualizadoPor: actorId, actualizadoEn: ahora })
      .where(eq(expediente.id, id));
  }

  async listar(f: FiltroExpedientes, tope: number): Promise<ExpedienteFila[]> {
    const c: SQL[] = [];
    if (f.codigo) c.push(ilike(expediente.codigo, `%${escapar(f.codigo)}%`));
    if (f.q) {
      const patron = `%${escapar(f.q)}%`;
      c.push(or(ilike(expediente.titulo, patron), ilike(expediente.descripcion, patron))!);
    }
    if (f.numeroDocumento) {
      c.push(
        sql`EXISTS (SELECT 1 FROM ${documentoExpediente} de
              JOIN ${documento} d ON d.id = de.documento_id
              WHERE de.expediente_id = ${expediente.id} AND de.activo
                AND d.numero ILIKE ${`%${escapar(f.numeroDocumento)}%`})`,
      );
    }
    if (f.creadoDesde) c.push(gte(expediente.creadoEn, f.creadoDesde));
    if (f.creadoHasta) c.push(lte(expediente.creadoEn, f.creadoHasta));
    if (f.activo !== undefined) c.push(eq(expediente.activo, f.activo));
    return this.db
      .select(columnas)
      .from(expediente)
      .where(c.length > 0 ? and(...c) : undefined)
      .orderBy(desc(expediente.creadoEn), asc(expediente.codigo))
      .limit(tope);
  }

  async vinculosDe(
    expedienteId: string,
    incluirInactivos: boolean,
  ): Promise<VinculoConDocumento[]> {
    return this.db
      .select({
        expedienteId: documentoExpediente.expedienteId,
        documentoId: documentoExpediente.documentoId,
        relacion: documentoExpediente.relacion,
        activo: documentoExpediente.activo,
        numero: documento.numero,
        categoria: documento.categoria,
      })
      .from(documentoExpediente)
      .innerJoin(documento, eq(documento.id, documentoExpediente.documentoId))
      .where(
        and(
          eq(documentoExpediente.expedienteId, expedienteId),
          incluirInactivos ? undefined : eq(documentoExpediente.activo, true),
        ),
      )
      .orderBy(asc(documento.numero));
  }

  async vinculoTx(tx: Transaccion, expedienteId: string, documentoId: string) {
    const [v] = await ejecutorDe(tx)
      .select({
        expedienteId: documentoExpediente.expedienteId,
        documentoId: documentoExpediente.documentoId,
        relacion: documentoExpediente.relacion,
        activo: documentoExpediente.activo,
      })
      .from(documentoExpediente)
      .where(
        and(
          eq(documentoExpediente.expedienteId, expedienteId),
          eq(documentoExpediente.documentoId, documentoId),
        ),
      )
      .for('update');
    return v ?? null;
  }

  async insertarVinculoTx(tx: Transaccion, v: VinculoFila, actorId: string, ahora: Date) {
    await ejecutorDe(tx)
      .insert(documentoExpediente)
      .values({
        ...v,
        creadoPor: actorId,
        creadoEn: ahora,
        actualizadoPor: actorId,
        actualizadoEn: ahora,
      });
  }

  async actualizarVinculoTx(
    tx: Transaccion,
    expedienteId: string,
    documentoId: string,
    cambios: Partial<Pick<VinculoFila, 'relacion' | 'activo'>>,
    actorId: string,
    ahora: Date,
  ) {
    await ejecutorDe(tx)
      .update(documentoExpediente)
      .set({ ...cambios, actualizadoPor: actorId, actualizadoEn: ahora })
      .where(
        and(
          eq(documentoExpediente.expedienteId, expedienteId),
          eq(documentoExpediente.documentoId, documentoId),
        ),
      );
  }

  async deDocumento(documentoId: string): Promise<VinculoDeDocumento[]> {
    const filas = await this.db
      .select({ ...columnas, relacion: documentoExpediente.relacion })
      .from(documentoExpediente)
      .innerJoin(expediente, eq(expediente.id, documentoExpediente.expedienteId))
      .where(
        and(eq(documentoExpediente.documentoId, documentoId), eq(documentoExpediente.activo, true)),
      )
      .orderBy(asc(expediente.codigo));
    return filas.map(({ relacion, ...e }) => ({ expediente: e, relacion }));
  }

  async eventosDeVinculo(documentoId: string): Promise<EventoDeVinculo[]> {
    const filas = await this.db
      .select({
        ocurridoEn: bitacora.ocurridoEn,
        usuarioId: bitacora.usuarioId,
        nombre: usuario.nombreCompleto,
        accion: bitacora.accion,
        entidadId: bitacora.entidadId,
        despues: bitacora.despues,
      })
      .from(bitacora)
      .leftJoin(usuario, eq(usuario.id, bitacora.usuarioId))
      .where(
        and(eq(bitacora.documentoId, documentoId), eq(bitacora.entidad, 'documento_expediente')),
      )
      .orderBy(asc(bitacora.id));
    return filas.map((f) => {
      const d =
        f.despues !== null && typeof f.despues === 'object' && !Array.isArray(f.despues)
          ? (f.despues as Record<string, unknown>)
          : {};
      return {
        expedienteId: f.entidadId,
        ocurridoEn: f.ocurridoEn,
        usuario: f.usuarioId ? { id: f.usuarioId, nombreCompleto: f.nombre ?? '' } : null,
        accion: f.accion,
        expedienteCodigo: typeof d.expedienteCodigo === 'string' ? d.expedienteCodigo : null,
        relacion: typeof d.relacion === 'string' ? d.relacion : null,
      };
    });
  }
}
