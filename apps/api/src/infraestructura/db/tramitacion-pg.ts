import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { and, asc, eq, gte, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  CambioDeTramite,
  DocumentoEnCurso,
  EdicionDeLista,
  EtapaConProblema,
  MovimientoDeLista,
  ElementoBandeja,
  FiltroBandeja,
  CampoOrdenConsulta,
  FiltroConsulta,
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
  bitacora,
  documento,
  etapa,
  flujo,
  motivo,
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

/** Clave del `pg_advisory_xact_lock` del job de plazos (las de la bitácora y la seguridad son otras). */
const CANDADO_JOB_PLAZOS = 7_240_072;

const escapar = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * La columna contiene `texto`, sin distinguir tildes ni mayúsculas. Usa los índices trigrama de
 * la migración 0013 (`sgd_normalizar`, docs/04 §3.2): «gestion» encuentra «Gestión».
 */
const contiene = (columna: AnyPgColumn, texto: string) =>
  sql`public.sgd_normalizar(${columna}) LIKE public.sgd_normalizar(${`%${escapar(texto)}%`})`;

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
    // Un aviso de configuración ya enviado a ese usuario por esa etapa no se repite.
    await ejecutorDe(tx).insert(notificacion).values(notificaciones).onConflictDoNothing();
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

  async tomarCandadoDelJobTx(tx: Transaccion): Promise<boolean> {
    const r = await ejecutorDe(tx).execute<{ ok: boolean }>(
      sql`SELECT pg_try_advisory_xact_lock(${CANDADO_JOB_PLAZOS}) AS ok`,
    );
    return r.rows[0]?.ok === true;
  }

  async documentosEnCursoTx(tx: Transaccion): Promise<DocumentoEnCurso[]> {
    const filas = await ejecutorDe(tx)
      .select({
        id: documento.id,
        categoria: documento.categoria,
        estado: documento.estado,
        areaActualId: documento.areaActualId,
        areaOrigenId: documento.areaOrigenId,
        etapaId: documento.etapaActualId,
        rolId: etapa.rolId,
        responsableUsuarioId: documento.responsableUsuarioId,
        oficinaIngresoEn: documento.oficinaIngresoEn,
        oficinaVenceEn: documento.oficinaVenceEn,
        semaforo: documento.semaforo,
      })
      .from(documento)
      .leftJoin(etapa, eq(etapa.id, documento.etapaActualId))
      .where(inArray(documento.estado, ['EN_TRAMITE', 'DEVUELTO']))
      .orderBy(asc(documento.numero));
    return filas
      .filter((f) => f.oficinaIngresoEn !== null && f.oficinaVenceEn !== null)
      .map((f) => ({
        ...f,
        oficinaIngresoEn: f.oficinaIngresoEn!,
        oficinaVenceEn: f.oficinaVenceEn!,
      }));
  }

  async actualizarPlazoTx(
    tx: Transaccion,
    documentoId: string,
    plazo: { oficinaVenceEn: Date; semaforo: DocumentoEnCurso['semaforo'] & string },
  ): Promise<void> {
    // El job no es una acción de nadie: no cambia `actualizado_por` ni la fecha de edición.
    await ejecutorDe(tx)
      .update(documento)
      .set({ oficinaVenceEn: plazo.oficinaVenceEn, semaforo: plazo.semaforo })
      .where(eq(documento.id, documentoId));
  }

  async usuariosConPermisoGlobalTx(tx: Transaccion, modulo: string, accion: string) {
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
          sql`${permiso.modulo} = ${modulo}`,
          sql`${permiso.accion} = ${accion}`,
        ),
      );
    return filas.map((f) => f.id);
  }

  async etapasConProblemaTx(tx: Transaccion): Promise<EtapaConProblema[]> {
    const r = await ejecutorDe(tx).execute<{
      etapa_id: string;
      orden: number;
      nombre: string;
      tipo_codigo: string;
      area_codigo: string;
      rol_codigo: string;
      area_activa: boolean;
      hay_usuarios: boolean;
    }>(sql`
      SELECT e.id AS etapa_id, e.orden, e.nombre, t.codigo AS tipo_codigo, a.codigo AS area_codigo,
             r.codigo AS rol_codigo, a.activo AS area_activa,
             EXISTS (
               SELECT 1 FROM usuario u
               JOIN usuario_rol ur ON ur.usuario_id = u.id AND ur.activo
               JOIN rol r2 ON r2.id = ur.rol_id AND r2.activo
               WHERE u.activo AND u.area_id = e.area_id AND ur.rol_id = e.rol_id
             ) AS hay_usuarios
      FROM etapa e
      JOIN flujo f ON f.id = e.flujo_id AND f.vigente
      JOIN tipo_documento t ON t.id = f.tipo_documento_id AND t.activo
      JOIN area a ON a.id = e.area_id
      JOIN rol r ON r.id = e.rol_id
      ORDER BY t.codigo, e.orden`);
    const problemas: EtapaConProblema[] = [];
    for (const f of r.rows) {
      if (f.area_activa && f.hay_usuarios) continue;
      problemas.push({
        etapaId: f.etapa_id,
        orden: f.orden,
        nombre: f.nombre,
        tipoCodigo: f.tipo_codigo,
        areaCodigo: f.area_codigo,
        rolCodigo: f.rol_codigo,
        problema: f.area_activa ? 'ETAPA_SIN_USUARIOS' : 'OFICINA_INACTIVA',
      });
    }
    return problemas;
  }

  async flujoPorId(flujoId: string): Promise<FlujoDeTramite | null> {
    const [f] = await this.db.select({ id: flujo.id }).from(flujo).where(eq(flujo.id, flujoId));
    if (!f) return null;
    const etapas = await this.db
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
    const umbrales = await this.db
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

  async movimientosDelDocumento(documentoId: string): Promise<MovimientoDeLista[]> {
    const destino = alias(etapa, 'etapa_destino');
    const actor = alias(usuario, 'actor');
    const asignado = alias(usuario, 'asignado');
    const filas = await this.db
      .select({
        id: movimiento.id,
        accion: movimiento.accion,
        ocurridoEn: movimiento.ocurridoEn,
        etapaOrden: etapa.orden,
        etapaNombre: etapa.nombre,
        areaCodigo: area.codigo,
        areaNombre: area.nombre,
        destinoOrden: destino.orden,
        destinoNombre: destino.nombre,
        asignadoId: asignado.id,
        asignadoNombre: asignado.nombreCompleto,
        motivoId: motivo.id,
        motivoTipo: motivo.tipo,
        motivoCodigo: motivo.codigo,
        motivoDescripcion: motivo.descripcion,
        estadoAnterior: movimiento.estadoAnterior,
        estadoNuevo: movimiento.estadoNuevo,
        comentario: movimiento.comentario,
        actorId: actor.id,
        actorNombre: actor.nombreCompleto,
        duracionOficinaSeg: movimiento.duracionOficinaSeg,
        vencido: movimiento.vencido,
      })
      .from(movimiento)
      .leftJoin(etapa, eq(etapa.id, movimiento.etapaId))
      .leftJoin(area, eq(area.id, movimiento.areaId))
      .leftJoin(destino, eq(destino.id, movimiento.etapaDestinoId))
      .leftJoin(asignado, eq(asignado.id, movimiento.usuarioDestinoId))
      .leftJoin(motivo, eq(motivo.id, movimiento.motivoId))
      .innerJoin(actor, eq(actor.id, movimiento.usuarioId))
      .where(eq(movimiento.documentoId, documentoId))
      .orderBy(asc(movimiento.ocurridoEn), asc(movimiento.id));
    return filas.map((f) => ({
      id: f.id,
      accion: f.accion,
      ocurridoEn: f.ocurridoEn,
      etapa: f.etapaOrden === null ? null : { orden: f.etapaOrden, nombre: f.etapaNombre! },
      area: f.areaCodigo === null ? null : { codigo: f.areaCodigo, nombre: f.areaNombre! },
      etapaDestino:
        f.destinoOrden === null ? null : { orden: f.destinoOrden, nombre: f.destinoNombre! },
      usuarioDestino: f.asignadoId ? { id: f.asignadoId, nombreCompleto: f.asignadoNombre! } : null,
      motivo: f.motivoId
        ? {
            id: f.motivoId,
            tipo: f.motivoTipo!,
            codigo: f.motivoCodigo!,
            descripcion: f.motivoDescripcion!,
          }
        : null,
      estadoAnterior: f.estadoAnterior,
      estadoNuevo: f.estadoNuevo,
      comentario: f.comentario,
      usuario: { id: f.actorId, nombreCompleto: f.actorNombre },
      duracionOficinaSeg: f.duracionOficinaSeg,
      vencido: f.vencido,
    }));
  }

  async edicionesDelDocumento(documentoId: string): Promise<EdicionDeLista[]> {
    const filas = await this.db
      .select({
        ocurridoEn: bitacora.ocurridoEn,
        usuarioId: bitacora.usuarioId,
        nombre: usuario.nombreCompleto,
        accion: bitacora.accion,
        antes: bitacora.antes,
        despues: bitacora.despues,
      })
      .from(bitacora)
      .leftJoin(usuario, eq(usuario.id, bitacora.usuarioId))
      .where(and(eq(bitacora.documentoId, documentoId), eq(bitacora.accion, 'documento.editar')))
      .orderBy(asc(bitacora.id));
    const objeto = (v: unknown) =>
      v !== null && typeof v === 'object' && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : null;
    return filas.map((f) => ({
      ocurridoEn: f.ocurridoEn,
      usuario: f.usuarioId ? { id: f.usuarioId, nombreCompleto: f.nombre ?? '' } : null,
      accion: f.accion,
      antes: objeto(f.antes),
      despues: objeto(f.despues),
    }));
  }

  async responsablesDeEtapa(areaId: string, rolId: string) {
    return this.db
      .selectDistinct({ id: usuario.id, nombreCompleto: usuario.nombreCompleto })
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
      )
      .orderBy(asc(usuario.nombreCompleto));
  }

  async accionesDelDocumento(documentoId: string) {
    const filas = await this.db
      .select({ accion: movimiento.accion })
      .from(movimiento)
      .where(eq(movimiento.documentoId, documentoId))
      .orderBy(asc(movimiento.ocurridoEn), asc(movimiento.id));
    return filas.map((f) => f.accion);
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
      condiciones.push(
        or(
          contiene(documento.numero, f.q),
          contiene(documento.asunto, f.q),
          contiene(documento.descripcion, f.q),
        )!,
      );
    }

    return this.seleccionar(
      condiciones,
      [sql`${documento.oficinaVenceEn} ASC NULLS LAST`, asc(documento.numero)],
      tope,
    );
  }

  private async seleccionar(
    condiciones: SQL[],
    orden: SQL[],
    tope: number,
  ): Promise<ElementoBandeja[]> {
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
        creadoEn: documento.creadoEn,
        remitente: documento.remitente,
      })
      .from(documento)
      .innerJoin(tipoDocumento, eq(tipoDocumento.id, documento.tipoDocumentoId))
      .leftJoin(etapa, eq(etapa.id, documento.etapaActualId))
      .leftJoin(area, eq(area.id, documento.areaActualId))
      .leftJoin(tercero, eq(tercero.id, documento.terceroId))
      .leftJoin(usuario, eq(usuario.id, documento.responsableUsuarioId))
      .where(and(...condiciones))
      .orderBy(...orden)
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
      creadoEn: r.creadoEn,
      remitente: r.remitente,
    }));
  }

  async consultar(f: FiltroConsulta, tope: number): Promise<ElementoBandeja[]> {
    const c: SQL[] = [eq(documento.categoria, f.categoria)];
    if (f.numero) c.push(contiene(documento.numero, f.numero));
    if (f.tipoDocumentoId) c.push(eq(documento.tipoDocumentoId, f.tipoDocumentoId));
    if (f.estado) c.push(eq(documento.estado, f.estado));
    if (f.semaforo) c.push(eq(documento.semaforo, f.semaforo));
    if (f.areaActualId) c.push(eq(documento.areaActualId, f.areaActualId));
    if (f.areaOrigenId) c.push(eq(documento.areaOrigenId, f.areaOrigenId));
    if (f.responsableUsuarioId) c.push(eq(documento.responsableUsuarioId, f.responsableUsuarioId));
    if (f.remitente) c.push(contiene(documento.remitente, f.remitente));
    if (f.destinatario) c.push(contiene(documento.destinatario, f.destinatario));
    if (f.asunto) c.push(contiene(documento.asunto, f.asunto));
    if (f.creadoDesde) c.push(gte(documento.creadoEn, f.creadoDesde));
    if (f.creadoHasta) c.push(lte(documento.creadoEn, f.creadoHasta));
    if (f.confidencial !== undefined) c.push(eq(documento.confidencial, f.confidencial));
    if (f.subtipoDocumentoId) c.push(eq(documento.subtipoDocumentoId, f.subtipoDocumentoId));
    if (f.terceroId) c.push(eq(documento.terceroId, f.terceroId));
    if (f.montoMin) c.push(gte(documento.monto, f.montoMin));
    if (f.montoMax) c.push(lte(documento.monto, f.montoMax));
    if (f.claseValor) c.push(eq(tipoDocumento.claseValor, f.claseValor));
    if (f.fechaVencimientoDesde) {
      c.push(gte(documento.fechaVencimiento, f.fechaVencimientoDesde));
    }
    if (f.fechaVencimientoHasta) {
      c.push(lte(documento.fechaVencimiento, f.fechaVencimientoHasta));
    }
    if (f.q) {
      c.push(
        or(
          contiene(documento.numero, f.q),
          contiene(documento.asunto, f.q),
          contiene(documento.descripcion, f.q),
          contiene(documento.remitente, f.q),
        )!,
      );
    }
    return this.seleccionar(c, ordenDeConsulta(f.orden), tope);
  }
}

const COLUMNA_ORDEN: Record<CampoOrdenConsulta, AnyPgColumn> = {
  numero: documento.numero,
  creadoEn: documento.creadoEn,
  actualizadoEn: documento.actualizadoEn,
  oficinaVenceEn: documento.oficinaVenceEn,
  monto: documento.monto,
  fechaVencimiento: documento.fechaVencimiento,
};

/**
 * `ORDER BY` de la consulta (docs/05 §3): los vacíos van al final en ambos sentidos y `numero`
 * desempata, para que las páginas no repitan ni salten filas.
 */
function ordenDeConsulta(orden: FiltroConsulta['orden']): SQL[] {
  const criterios = orden?.length ? orden : [{ campo: 'creadoEn' as const, descendente: true }];
  const sentencias = criterios.map(
    ({ campo, descendente }) =>
      sql`${COLUMNA_ORDEN[campo]} ${sql.raw(descendente ? 'DESC' : 'ASC')} NULLS LAST`,
  );
  if (!criterios.some((x) => x.campo === 'numero')) sentencias.push(asc(documento.numero));
  return sentencias;
}
