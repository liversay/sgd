import { alias } from 'drizzle-orm/pg-core';
import { and, asc, eq, gte, inArray, lte, type SQL } from 'drizzle-orm';
import type { FiltroLecturaSig, RepositorioSig } from '../../aplicacion/sig/puertos.js';
import type { DocSig, MovSig } from '../../dominio/sig/indicadores.js';
import type { Conexion } from './conexion.js';
import {
  area,
  documento,
  etapa,
  motivo,
  movimiento,
  subtipoDocumento,
  tercero,
  tipoDocumento,
  usuario,
} from './esquema.js';

const etapaDestino = alias(etapa, 'etapa_destino');

export class RepositorioSigPg implements RepositorioSig {
  constructor(private readonly db: Conexion) {}

  async leer(filtro: FiltroLecturaSig, tope: number) {
    const c: SQL[] = [];
    if (filtro.desde) c.push(gte(documento.creadoEn, filtro.desde));
    if (filtro.hasta) c.push(lte(documento.creadoEn, filtro.hasta));
    if (filtro.categoria) c.push(eq(documento.categoria, filtro.categoria));
    if (filtro.tipoDocumentoId) c.push(eq(documento.tipoDocumentoId, filtro.tipoDocumentoId));
    if (filtro.claseValor) c.push(eq(tipoDocumento.claseValor, filtro.claseValor));
    const donde = c.length > 0 ? and(...c) : undefined;

    const filas = await this.db
      .select({
        id: documento.id,
        numero: documento.numero,
        categoria: documento.categoria,
        tipoDocumentoId: documento.tipoDocumentoId,
        tipoCodigo: tipoDocumento.codigo,
        claseValor: tipoDocumento.claseValor,
        subtipoId: documento.subtipoDocumentoId,
        subtipoNombre: subtipoDocumento.nombre,
        terceroId: documento.terceroId,
        terceroNombre: tercero.razonSocial,
        monto: documento.monto,
        estado: documento.estado,
        confidencial: documento.confidencial,
        asunto: documento.asunto,
        areaOrigenId: documento.areaOrigenId,
        areaActualId: documento.areaActualId,
        responsableId: documento.responsableUsuarioId,
        responsableNombre: usuario.nombreCompleto,
        etapaActualId: documento.etapaActualId,
        etapaNombre: etapa.nombre,
        semaforo: documento.semaforo,
        oficinaIngresoEn: documento.oficinaIngresoEn,
        fechaVencimiento: documento.fechaVencimiento,
        creadoEn: documento.creadoEn,
      })
      .from(documento)
      .innerJoin(tipoDocumento, eq(tipoDocumento.id, documento.tipoDocumentoId))
      .leftJoin(subtipoDocumento, eq(subtipoDocumento.id, documento.subtipoDocumentoId))
      .leftJoin(tercero, eq(tercero.id, documento.terceroId))
      .leftJoin(usuario, eq(usuario.id, documento.responsableUsuarioId))
      .leftJoin(etapa, eq(etapa.id, documento.etapaActualId))
      .where(donde)
      .orderBy(asc(documento.creadoEn), asc(documento.id))
      .limit(tope);

    // Solo los movimientos de los documentos leídos: el mismo filtro y el mismo tope.
    const leidos = this.db
      .select({ id: documento.id })
      .from(documento)
      .innerJoin(tipoDocumento, eq(tipoDocumento.id, documento.tipoDocumentoId))
      .where(donde)
      .orderBy(asc(documento.creadoEn), asc(documento.id))
      .limit(tope);
    const movs = await this.db
      .select({
        documentoId: movimiento.documentoId,
        accion: movimiento.accion,
        areaId: movimiento.areaId,
        estadoNuevo: movimiento.estadoNuevo,
        motivoId: movimiento.motivoId,
        motivoDescripcion: motivo.descripcion,
        ocurridoEn: movimiento.ocurridoEn,
        duracionOficinaSeg: movimiento.duracionOficinaSeg,
        vencido: movimiento.vencido,
        usuarioId: movimiento.usuarioId,
        usuarioNombre: usuario.nombreCompleto,
        etapaNombre: etapa.nombre,
        etapaDestinoNombre: etapaDestino.nombre,
      })
      .from(movimiento)
      .leftJoin(motivo, eq(motivo.id, movimiento.motivoId))
      .leftJoin(usuario, eq(usuario.id, movimiento.usuarioId))
      .leftJoin(etapa, eq(etapa.id, movimiento.etapaId))
      .leftJoin(etapaDestino, eq(etapaDestino.id, movimiento.etapaDestinoId))
      .where(inArray(movimiento.documentoId, leidos))
      .orderBy(asc(movimiento.ocurridoEn));

    const ids = new Set(filas.map((f) => f.id));
    const movimientos: MovSig[] = movs.filter((m) => ids.has(m.documentoId));
    const pasos = new Map<string, Set<string>>();
    for (const m of movimientos) {
      if (m.areaId === null) continue;
      const s = pasos.get(m.documentoId) ?? new Set<string>();
      s.add(m.areaId);
      pasos.set(m.documentoId, s);
    }
    const docs: DocSig[] = filas.map((f) => ({
      ...f,
      areasPorLasQuePaso: [...(pasos.get(f.id) ?? [])],
    }));
    return { docs, movs: movimientos };
  }

  async areas() {
    return this.db
      .select({ id: area.id, codigo: area.codigo, nombre: area.nombre, activo: area.activo })
      .from(area)
      .orderBy(asc(area.codigo));
  }
}
