import { and, asc, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  CambiosDocumento,
  DocumentoDetalle,
  DocumentoFila,
  Duplicado,
  FlujoVigente,
  MovimientoNuevo,
  RepositorioDocumentos,
} from '../../aplicacion/documentos/puertos.js';
import type { Json } from '../../dominio/bitacora/evento.js';
import type { Conexion } from './conexion.js';
import {
  area,
  documento,
  etapa,
  flujo,
  movimiento,
  rol,
  subtipoDocumento,
  tercero,
  tipoDocumento,
  umbralMonto,
  usuario,
} from './esquema.js';
import { ejecutorDe, type Ejecutor } from './unidad-de-trabajo.js';

type FilaPg = typeof documento.$inferSelect;

const aFila = (f: FilaPg): DocumentoFila => ({
  ...f,
  datosExtra: f.datosExtra as Record<string, unknown>,
  creadoPor: f.creadoPor!,
  actualizadoPor: f.actualizadoPor!,
});

/** Los cambios sin `datosExtra`, que se escribe aparte con su tipo `Json`. */
function sinDatosExtra(cambios: CambiosDocumento): Omit<CambiosDocumento, 'datosExtra'> {
  const resto = { ...cambios };
  delete resto.datosExtra;
  return resto;
}

const refArea = { id: area.id, codigo: area.codigo, nombre: area.nombre };

export class RepositorioDocumentosPg implements RepositorioDocumentos {
  constructor(private readonly db: Conexion) {}

  async flujoVigenteTx(tx: Transaccion, tipoId: string): Promise<FlujoVigente | null> {
    const ex = ejecutorDe(tx);
    const [vigente] = await ex
      .select({ id: flujo.id, version: flujo.version })
      .from(flujo)
      .where(and(eq(flujo.tipoDocumentoId, tipoId), eq(flujo.vigente, true)));
    if (!vigente) return null;
    const etapas = await ex
      .select({
        id: etapa.id,
        orden: etapa.orden,
        nombre: etapa.nombre,
        areaId: etapa.areaId,
        rolId: etapa.rolId,
        esAdicional: etapa.esAdicional,
      })
      .from(etapa)
      .where(eq(etapa.flujoId, vigente.id))
      .orderBy(asc(etapa.orden));
    const umbrales = await ex
      .select({ etapaId: umbralMonto.etapaId, montoDesde: umbralMonto.montoDesde })
      .from(umbralMonto)
      .where(eq(umbralMonto.flujoId, vigente.id));
    return { ...vigente, etapas, umbrales };
  }

  async siguienteCorrelativoTx(tx: Transaccion, anio: number): Promise<number> {
    // El `ON CONFLICT` crea la fila del año sin carreras y bloquea la fila hasta el `COMMIT`:
    // un rollback deshace el incremento y no quedan huecos (docs/04 §3.2, BR-02).
    const r = await ejecutorDe(tx).execute<{ ultimo: number }>(
      sql`INSERT INTO secuencia_documento (anio, ultimo) VALUES (${anio}, 1)
          ON CONFLICT (anio) DO UPDATE SET ultimo = secuencia_documento.ultimo + 1
          RETURNING ultimo`,
    );
    return Number(r.rows[0]!.ultimo);
  }

  async crearTx(tx: Transaccion, d: DocumentoFila): Promise<void> {
    await ejecutorDe(tx)
      .insert(documento)
      .values({ ...d, datosExtra: d.datosExtra as Json });
  }

  async insertarMovimientoTx(tx: Transaccion, m: MovimientoNuevo): Promise<void> {
    await ejecutorDe(tx).insert(movimiento).values(m);
  }

  async buscarDuplicados(c: {
    tipoDocumentoId?: string;
    remitente?: string;
    asunto?: string;
    terceroId?: string;
    monto?: string;
    sha256?: string | null;
    desde: Date;
  }): Promise<Duplicado[]> {
    const mismosDatosDeValor =
      c.tipoDocumentoId && c.terceroId && c.monto
        ? and(
            eq(documento.tipoDocumentoId, c.tipoDocumentoId),
            eq(documento.terceroId, c.terceroId),
            eq(documento.monto, c.monto),
            gte(documento.creadoEn, c.desde),
          )
        : undefined;
    const mismosDatosAdmin =
      c.tipoDocumentoId && c.remitente && c.asunto
        ? and(
            eq(documento.tipoDocumentoId, c.tipoDocumentoId),
            sql`lower(btrim(${documento.remitente})) = lower(${c.remitente})`,
            sql`lower(btrim(${documento.asunto})) = lower(${c.asunto})`,
            gte(documento.creadoEn, c.desde),
          )
        : undefined;
    const mismosDatos = or(mismosDatosAdmin, mismosDatosDeValor);
    const mismoPdf = c.sha256 ? eq(documento.pdfOrigenSha256, c.sha256) : undefined;
    if (!mismosDatos && !mismoPdf) return [];
    const filas = await this.db
      .select({
        id: documento.id,
        numero: documento.numero,
        sha: documento.pdfOrigenSha256,
        confidencial: documento.confidencial,
        creadoPor: documento.creadoPor,
      })
      .from(documento)
      .where(or(mismoPdf, mismosDatos))
      .orderBy(desc(documento.creadoEn))
      .limit(5);
    return filas.map((f) => ({
      id: f.id,
      numero: f.numero,
      confidencial: f.confidencial,
      creadoPor: f.creadoPor!,
      motivo: c.sha256 && f.sha === c.sha256 ? 'PDF' : 'DATOS',
    }));
  }

  detalle(id: string): Promise<DocumentoDetalle | null> {
    return this.leer(this.db, id, false);
  }

  detalleTx(tx: Transaccion, id: string): Promise<DocumentoDetalle | null> {
    return this.leer(ejecutorDe(tx), id, true);
  }

  private async leer(
    ex: Ejecutor | Conexion,
    id: string,
    bloquear: boolean,
  ): Promise<DocumentoDetalle | null> {
    const consulta = ex.select().from(documento).where(eq(documento.id, id));
    const [fila] = await (bloquear ? consulta.for('update') : consulta);
    if (!fila) return null;
    const d = aFila(fila);
    const [tipo] = await ex
      .select({
        id: tipoDocumento.id,
        codigo: tipoDocumento.codigo,
        nombre: tipoDocumento.nombre,
        claseValor: tipoDocumento.claseValor,
      })
      .from(tipoDocumento)
      .where(eq(tipoDocumento.id, d.tipoDocumentoId));
    const areas = await ex
      .select(refArea)
      .from(area)
      .where(
        inArray(
          area.id,
          [d.areaOrigenId, d.areaActualId].filter((x): x is string => !!x),
        ),
      );
    const area_ = (areaId: string | null) => areas.find((a) => a.id === areaId) ?? null;
    const [fl] = d.flujoId
      ? await ex
          .select({ id: flujo.id, version: flujo.version })
          .from(flujo)
          .where(eq(flujo.id, d.flujoId))
      : [null];
    let etapaActual: DocumentoDetalle['etapaActual'] = null;
    if (d.etapaActualId) {
      const [e] = await ex
        .select({
          id: etapa.id,
          orden: etapa.orden,
          nombre: etapa.nombre,
          areaId: etapa.areaId,
          rolId: etapa.rolId,
          rolCodigo: rol.codigo,
          rolNombre: rol.nombre,
        })
        .from(etapa)
        .innerJoin(rol, eq(rol.id, etapa.rolId))
        .where(eq(etapa.id, d.etapaActualId));
      const [areaEtapa] = e
        ? await ex.select(refArea).from(area).where(eq(area.id, e.areaId))
        : [undefined];
      if (e && areaEtapa) {
        etapaActual = {
          id: e.id,
          orden: e.orden,
          nombre: e.nombre,
          areaId: e.areaId,
          rolId: e.rolId,
          area: areaEtapa,
          rol: { id: e.rolId, codigo: e.rolCodigo, nombre: e.rolNombre },
        };
      }
    }
    const [sub] = d.subtipoDocumentoId
      ? await ex
          .select({
            id: subtipoDocumento.id,
            codigo: subtipoDocumento.codigo,
            nombre: subtipoDocumento.nombre,
          })
          .from(subtipoDocumento)
          .where(eq(subtipoDocumento.id, d.subtipoDocumentoId))
      : [null];
    const [ter] = d.terceroId
      ? await ex
          .select({
            id: tercero.id,
            tipoIdentificacion: tercero.tipoIdentificacion,
            identificacion: tercero.identificacion,
            razonSocial: tercero.razonSocial,
          })
          .from(tercero)
          .where(eq(tercero.id, d.terceroId))
      : [null];
    const idsUsuarios = [d.responsableUsuarioId, d.creadoPor, d.actualizadoPor].filter(
      (x): x is string => !!x,
    );
    const usuarios = await ex
      .select({ id: usuario.id, nombreCompleto: usuario.nombreCompleto })
      .from(usuario)
      .where(inArray(usuario.id, idsUsuarios));
    const persona = (uid: string) => usuarios.find((u) => u.id === uid)!;
    return {
      ...d,
      tipo: tipo!,
      areaOrigen: area_(d.areaOrigenId)!,
      areaActual: area_(d.areaActualId),
      subtipo: sub ?? null,
      tercero: ter ?? null,
      flujo: fl ?? null,
      etapaActual,
      responsable: d.responsableUsuarioId ? persona(d.responsableUsuarioId) : null,
      creadoPorUsuario: persona(d.creadoPor),
      actualizadoPorUsuario: persona(d.actualizadoPor),
    };
  }

  async actuoSobre(documentoId: string, usuarioId: string): Promise<boolean> {
    const [f] = await this.db
      .select({ id: movimiento.id })
      .from(movimiento)
      .where(and(eq(movimiento.documentoId, documentoId), eq(movimiento.usuarioId, usuarioId)))
      .limit(1);
    return !!f;
  }

  async pasoPorOficina(documentoId: string, areaId: string): Promise<boolean> {
    const [f] = await this.db
      .select({ id: movimiento.id })
      .from(movimiento)
      .where(and(eq(movimiento.documentoId, documentoId), eq(movimiento.areaId, areaId)))
      .limit(1);
    return !!f;
  }

  async actualizarTx(
    tx: Transaccion,
    id: string,
    cambios: CambiosDocumento,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(documento)
      .set({
        ...sinDatosExtra(cambios),
        ...(cambios.datosExtra ? { datosExtra: cambios.datosExtra as Json } : {}),
        actualizadoPor: actorId,
        actualizadoEn: ahora,
      })
      .where(eq(documento.id, id));
  }
}
