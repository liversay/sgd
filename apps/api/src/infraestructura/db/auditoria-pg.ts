import { and, asc, desc, eq, gt, gte, lte, sql, type SQL } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  FiltroSellos,
  RepositorioAuditoria,
  SelloFila,
} from '../../aplicacion/auditoria/puertos.js';
import type { EventoGuardado } from '../../dominio/bitacora/verificacion.js';
import { CANDADO_BITACORA } from './bitacora-pg.js';
import type { Conexion } from './conexion.js';
import {
  bitacora,
  notificacion,
  permiso,
  rol,
  selloBitacora,
  usuario,
  usuarioRol,
} from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

const aSello = (f: typeof selloBitacora.$inferSelect): SelloFila => ({
  id: f.id,
  generadoEn: f.generadoEn,
  ultimoBitacoraId: f.ultimoBitacoraId,
  ultimoHash: f.ultimoHash,
  notificados: f.notificados,
});

export class RepositorioAuditoriaPg implements RepositorioAuditoria {
  constructor(private readonly db: Conexion) {}

  async leerLote(despuesDeId: number, limite: number): Promise<EventoGuardado[]> {
    const filas = await this.db
      .select()
      .from(bitacora)
      .where(gt(bitacora.id, despuesDeId))
      .orderBy(asc(bitacora.id))
      .limit(limite);
    return filas.map((f) => ({
      id: f.id,
      ocurridoEn: f.ocurridoEn,
      usuarioId: f.usuarioId,
      accion: f.accion,
      entidad: f.entidad,
      entidadId: f.entidadId,
      documentoId: f.documentoId,
      antes: f.antes,
      despues: f.despues,
      ip: f.ip,
      userAgent: f.userAgent,
      hashAnterior: f.hashAnterior,
      hash: f.hash,
    }));
  }

  async eventoPorId(id: number) {
    const [f] = await this.db
      .select({ id: bitacora.id, hash: bitacora.hash })
      .from(bitacora)
      .where(eq(bitacora.id, id));
    return f ?? null;
  }

  async bloquearBitacoraTx(tx: Transaccion): Promise<void> {
    await ejecutorDe(tx).execute(sql`SELECT pg_advisory_xact_lock(${CANDADO_BITACORA})`);
  }

  async ultimoEventoTx(tx: Transaccion) {
    const [f] = await ejecutorDe(tx)
      .select({ id: bitacora.id, hash: bitacora.hash })
      .from(bitacora)
      .orderBy(desc(bitacora.id))
      .limit(1);
    return f ?? null;
  }

  async selloEntreTx(tx: Transaccion, desde: Date, hasta: Date) {
    const [f] = await ejecutorDe(tx)
      .select()
      .from(selloBitacora)
      .where(and(gte(selloBitacora.generadoEn, desde), lte(selloBitacora.generadoEn, hasta)))
      .limit(1);
    return f ? aSello(f) : null;
  }

  async insertarSelloTx(tx: Transaccion, sello: Omit<SelloFila, 'id'>): Promise<number> {
    const [f] = await ejecutorDe(tx)
      .insert(selloBitacora)
      .values({
        generadoEn: sello.generadoEn,
        ultimoBitacoraId: sello.ultimoBitacoraId,
        ultimoHash: sello.ultimoHash,
        notificados: sello.notificados,
      })
      .returning({ id: selloBitacora.id });
    return f!.id;
  }

  async usuariosQueVerificanTx(tx: Transaccion): Promise<string[]> {
    const filas = await ejecutorDe(tx)
      .selectDistinct({ id: usuario.id })
      .from(usuario)
      .innerJoin(usuarioRol, eq(usuarioRol.usuarioId, usuario.id))
      .innerJoin(rol, eq(rol.id, usuarioRol.rolId))
      .innerJoin(permiso, eq(permiso.rolId, rol.id))
      .where(
        and(
          eq(usuario.activo, true),
          eq(usuarioRol.activo, true),
          eq(rol.activo, true),
          eq(permiso.activo, true),
          sql`${permiso.modulo} = 'AUDITORIA'`,
          sql`${permiso.accion} = 'VERIFICAR'`,
        ),
      );
    return filas.map((f) => f.id);
  }

  async avisarSelloTx(
    tx: Transaccion,
    avisos: { id: string; usuarioId: string; selloId: number; creadaEn: Date }[],
  ): Promise<void> {
    if (avisos.length === 0) return;
    await ejecutorDe(tx)
      .insert(notificacion)
      .values(avisos.map((a) => ({ ...a, tipo: 'SELLO_BITACORA' as const })));
  }

  async listarSellos(filtro: FiltroSellos): Promise<SelloFila[]> {
    const c: SQL[] = [];
    if (filtro.generadoDesde) c.push(gte(selloBitacora.generadoEn, filtro.generadoDesde));
    if (filtro.generadoHasta) c.push(lte(selloBitacora.generadoEn, filtro.generadoHasta));
    const filas = await this.db
      .select()
      .from(selloBitacora)
      .where(and(...c))
      .orderBy(desc(selloBitacora.id));
    return filas.map(aSello);
  }

  async selloPorId(id: number) {
    const [f] = await this.db.select().from(selloBitacora).where(eq(selloBitacora.id, id));
    return f ? aSello(f) : null;
  }
}
