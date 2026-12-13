import { and, asc, eq, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  CambioDeTramite,
  ElementoBandeja,
  FiltroBandeja,
  FlujoDeTramite,
  MovimientoDeTramite,
  MovimientoPrevio,
  NotificacionNueva,
  RepositorioTramitacion,
  UsuarioDeTramite,
} from '../../aplicacion/tramitacion/puertos.js';
import type { Conexion } from './conexion.js';
import {
  area,
  documento,
  etapa,
  flujo,
  movimiento,
  notificacion,
  permiso,
  rol,
  tercero,
  tipoDocumento,
  umbralMonto,
  usuario,
  usuarioRol,
} from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

const escapar = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

export class RepositorioTramitacionPg implements RepositorioTramitacion {
  constructor(private readonly db: Conexion) {}

  async bloquearTx(tx: Transaccion, documentoId: string): Promise<void> {
    await ejecutorDe(tx).execute(
      sql`SELECT id FROM documento WHERE id = ${documentoId} FOR UPDATE`,
    );
  }

  async flujoTx(tx: Transaccion, flujoId: string): Promise<FlujoDeTramite | null> {
    const ex = ejecutorDe(tx);
    const [f] = await ex.select({ id: flujo.id }).from(flujo).where(eq(flujo.id, flujoId));
    if (!f) return null;
    const etapas = await ex
      .select({
        id: etapa.id,
        orden: etapa.orden,
        nombre: etapa.nombre,
        areaId: etapa.areaId,
        rolId: etapa.rolId,
        esAdicional: etapa.esAdicional,
        requiereComentario: etapa.requiereComentario,
        camposRequeridos: etapa.camposRequeridos,
      })
      .from(etapa)
      .where(eq(etapa.flujoId, flujoId))
      .orderBy(asc(etapa.orden));
    const umbrales = await ex
      .select({ etapaId: umbralMonto.etapaId, montoDesde: umbralMonto.montoDesde })
      .from(umbralMonto)
      .where(eq(umbralMonto.flujoId, flujoId));
    return {
      id: f.id,
      etapas: etapas.map((e) => ({
        ...e,
        camposRequeridos: Array.isArray(e.camposRequeridos)
          ? e.camposRequeridos.filter((c): c is string => typeof c === 'string')
          : [],
      })),
      umbrales,
    };
  }

  async movimientosTx(tx: Transaccion, documentoId: string): Promise<MovimientoPrevio[]> {
    return ejecutorDe(tx)
      .select({ accion: movimiento.accion, usuarioId: movimiento.usuarioId })
      .from(movimiento)
      .where(eq(movimiento.documentoId, documentoId))
      .orderBy(asc(movimiento.ocurridoEn), asc(movimiento.id));
  }

  async usuarioTx(tx: Transaccion, usuarioId: string): Promise<UsuarioDeTramite | null> {
    const ex = ejecutorDe(tx);
    const [u] = await ex
      .select({
        id: usuario.id,
        nombreCompleto: usuario.nombreCompleto,
        activo: usuario.activo,
        areaId: usuario.areaId,
      })
      .from(usuario)
      .where(eq(usuario.id, usuarioId));
    if (!u) return null;
    const roles = await ex
      .select({ id: usuarioRol.rolId })
      .from(usuarioRol)
      .innerJoin(rol, eq(rol.id, usuarioRol.rolId))
      .where(
        and(eq(usuarioRol.usuarioId, usuarioId), eq(usuarioRol.activo, true), eq(rol.activo, true)),
      );
    return { ...u, rolesIds: roles.map((r) => r.id) };
  }

  async usuariosConRolTx(tx: Transaccion, areaId: string, rolId: string): Promise<string[]> {
    const filas = await ejecutorDe(tx)
      .selectDistinct({ id: usuario.id })
      .from(usuario)
      .innerJoin(usuarioRol, eq(usuarioRol.usuarioId, usuario.id))
      .innerJoin(rol, eq(rol.id, usuarioRol.rolId))
      .where(
        and(
          eq(usuario.areaId, areaId),
          eq(usuario.activo, true),
          eq(usuarioRol.rolId, rolId),
          eq(usuarioRol.activo, true),
          eq(rol.activo, true),
        ),
      );
    return filas.map((f) => f.id);
  }

  async usuariosConPermisoTx(
    tx: Transaccion,
    areaId: string,
    modulo: string,
    accion: string,
  ): Promise<string[]> {
    const filas = await ejecutorDe(tx)
      .selectDistinct({ id: usuario.id })
      .from(usuario)
      .innerJoin(usuarioRol, eq(usuarioRol.usuarioId, usuario.id))
      .innerJoin(rol, eq(rol.id, usuarioRol.rolId))
      .innerJoin(permiso, eq(permiso.rolId, rol.id))
      .where(
        and(
          eq(usuario.areaId, areaId),
          eq(usuario.activo, true),
          eq(usuarioRol.activo, true),
          eq(rol.activo, true),
          eq(permiso.activo, true),
          sql`${permiso.modulo} = ${modulo}`,
          sql`${permiso.accion} = ${accion}`,
        ),
      );
    return filas.map((f) => f.id);
  }

  async jefeDeOficinaTx(tx: Transaccion, areaId: string): Promise<string | null> {
    const [a] = await ejecutorDe(tx)
      .select({ jefe: area.jefeUsuarioId })
      .from(area)
      .where(eq(area.id, areaId));
    return a?.jefe ?? null;
  }

  async candidatosDeReasignacion(rolId: string | null, areaOrigenId: string) {
    const consulta = this.db
      .selectDistinct({
        id: usuario.id,
        nombreCompleto: usuario.nombreCompleto,
        areaCodigo: area.codigo,
      })
      .from(usuario)
      .leftJoin(area, eq(area.id, usuario.areaId))
      .innerJoin(usuarioRol, eq(usuarioRol.usuarioId, usuario.id))
      .innerJoin(rol, eq(rol.id, usuarioRol.rolId));
    const activos = [eq(usuario.activo, true), eq(usuarioRol.activo, true), eq(rol.activo, true)];
    const filas = rolId
      ? await consulta.where(and(...activos, eq(usuarioRol.rolId, rolId)))
      : await consulta
          .innerJoin(permiso, eq(permiso.rolId, rol.id))
          .where(
            and(
              ...activos,
              eq(usuario.areaId, areaOrigenId),
              eq(permiso.activo, true),
              sql`${permiso.modulo} = 'REGISTRO'`,
              sql`${permiso.accion} = 'EDITAR'`,
            ),
          );
    return filas.sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto));
  }

  async jefeDeOficina(areaId: string): Promise<string | null> {
    const [a] = await this.db
      .select({ jefe: area.jefeUsuarioId })
      .from(area)
      .where(eq(area.id, areaId));
    return a?.jefe ?? null;
  }

  async areasTx(tx: Transaccion, ids: string[]) {
    if (ids.length === 0) return [];
    return ejecutorDe(tx)
      .select({ id: area.id, codigo: area.codigo, nombre: area.nombre })
      .from(area)
      .where(inArray(area.id, ids));
  }

  async aplicarTx(
    tx: Transaccion,
    documentoId: string,
    cambio: CambioDeTramite,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(documento)
      .set({ ...cambio, actualizadoEn: ahora, actualizadoPor: actorId })
      .where(eq(documento.id, documentoId));
  }

  async insertarMovimientoTx(tx: Transaccion, m: MovimientoDeTramite): Promise<void> {
    await ejecutorDe(tx).insert(movimiento).values(m);
  }

  async notificarTx(tx: Transaccion, notificaciones: NotificacionNueva[]): Promise<void> {
    if (notificaciones.length === 0) return;
    await ejecutorDe(tx).insert(notificacion).values(notificaciones);
  }

  async liberarDeUsuarioTx(
    tx: Transaccion,
    usuarioId: string,
    actorId: string,
    ahora: Date,
  ): Promise<string[]> {
    const filas = await ejecutorDe(tx)
      .update(documento)
      .set({ responsableUsuarioId: null, actualizadoEn: ahora, actualizadoPor: actorId })
      .where(
        and(
          eq(documento.responsableUsuarioId, usuarioId),
          inArray(documento.estado, ['EN_TRAMITE', 'DEVUELTO']),
        ),
      )
      .returning({ id: documento.id });
    return filas.map((f) => f.id);
  }

  async bandeja(f: FiltroBandeja, tope: number): Promise<ElementoBandeja[]> {
    const condiciones: SQL[] = [eq(documento.categoria, f.categoria)];
    const estados = f.estado ? [f.estado] : (['EN_TRAMITE', 'DEVUELTO'] as const);
    const propio = eq(documento.responsableUsuarioId, f.usuarioId);
    const delRol: SQL =
      f.areaId && f.rolesIds.length > 0
        ? and(
            isNull(documento.responsableUsuarioId),
            eq(etapa.areaId, f.areaId),
            inArray(etapa.rolId, f.rolesIds),
          )!
        : sql`false`;

    if (f.vista === 'devueltos') {
      condiciones.push(eq(documento.estado, 'DEVUELTO'), isNull(documento.etapaActualId));
      condiciones.push(
        or(
          propio,
          f.puedeEditar && f.areaId
            ? and(isNull(documento.responsableUsuarioId), eq(documento.areaActualId, f.areaId))
            : sql`false`,
        )!,
      );
    } else if (f.vista === 'oficina') {
      if (!f.areaId) return [];
      condiciones.push(
        inArray(documento.estado, [...estados]),
        eq(documento.areaActualId, f.areaId),
      );
    } else {
      condiciones.push(
        inArray(documento.estado, [...estados]),
        sql`${documento.etapaActualId} IS NOT NULL`,
      );
      condiciones.push(f.asignados ? propio : or(propio, delRol)!);
    }
    if (f.semaforo) condiciones.push(eq(documento.semaforo, f.semaforo));
    if (f.tipoDocumentoId) condiciones.push(eq(documento.tipoDocumentoId, f.tipoDocumentoId));
    if (f.subtipoDocumentoId)
      condiciones.push(eq(documento.subtipoDocumentoId, f.subtipoDocumentoId));
    if (f.terceroId) condiciones.push(eq(documento.terceroId, f.terceroId));
    if (f.montoMin) condiciones.push(gte(documento.monto, f.montoMin));
    if (f.montoMax) condiciones.push(lte(documento.monto, f.montoMax));
    if (f.q) {
      const patron = `%${escapar(f.q)}%`;
      condiciones.push(
        or(
          ilike(documento.numero, patron),
          ilike(documento.asunto, patron),
          ilike(documento.descripcion, patron),
        )!,
      );
    }

    const filas = await this.db
      .select({
        id: documento.id,
        numero: documento.numero,
        categoria: documento.categoria,
        tipoDocumentoId: documento.tipoDocumentoId,
        tipoCodigo: tipoDocumento.codigo,
        tipoNombre: tipoDocumento.nombre,
        asunto: documento.asunto,
        terceroId: tercero.id,
        terceroRazon: tercero.razonSocial,
        monto: documento.monto,
        estado: documento.estado,
        confidencial: documento.confidencial,
        etapaId: etapa.id,
        etapaOrden: etapa.orden,
        etapaNombre: etapa.nombre,
        areaActualId: documento.areaActualId,
        areaActualCodigo: area.codigo,
        areaActualNombre: area.nombre,
        areaOrigenId: documento.areaOrigenId,
        responsableId: usuario.id,
        responsableNombre: usuario.nombreCompleto,
        oficinaIngresoEn: documento.oficinaIngresoEn,
        oficinaVenceEn: documento.oficinaVenceEn,
        semaforo: documento.semaforo,
      })
      .from(documento)
      .innerJoin(tipoDocumento, eq(tipoDocumento.id, documento.tipoDocumentoId))
      .leftJoin(etapa, eq(etapa.id, documento.etapaActualId))
      .leftJoin(area, eq(area.id, documento.areaActualId))
      .leftJoin(tercero, eq(tercero.id, documento.terceroId))
      .leftJoin(usuario, eq(usuario.id, documento.responsableUsuarioId))
      .where(and(...condiciones))
      .orderBy(sql`${documento.oficinaVenceEn} ASC NULLS LAST`, asc(documento.numero))
      .limit(tope);

    return filas.map((r) => ({
      id: r.id,
      numero: r.numero,
      categoria: r.categoria,
      tipoDocumentoId: r.tipoDocumentoId,
      tipo: { id: r.tipoDocumentoId, codigo: r.tipoCodigo, nombre: r.tipoNombre },
      asunto: r.asunto,
      tercero: r.terceroId ? { id: r.terceroId, razonSocial: r.terceroRazon! } : null,
      monto: r.monto,
      estado: r.estado,
      confidencial: r.confidencial,
      etapaActual: r.etapaId
        ? { id: r.etapaId, orden: r.etapaOrden!, nombre: r.etapaNombre! }
        : null,
      areaActual: r.areaActualId
        ? { id: r.areaActualId, codigo: r.areaActualCodigo!, nombre: r.areaActualNombre! }
        : null,
      areaActualId: r.areaActualId,
      areaOrigenId: r.areaOrigenId,
      responsable: r.responsableId
        ? { id: r.responsableId, nombreCompleto: r.responsableNombre! }
        : null,
      oficinaIngresoEn: r.oficinaIngresoEn,
      oficinaVenceEn: r.oficinaVenceEn,
      semaforo: r.semaforo,
    }));
  }
}
