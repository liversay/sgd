import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';
import type {
  CambiosDocumento,
  DocumentoDetalle,
  DocumentoFila,
  Duplicado,
  FlujoVigente,
  MovimientoNuevo,
  RepositorioDocumentos,
} from '../../src/aplicacion/documentos/puertos.js';

const ref = (id: string) => ({ id, codigo: id.toUpperCase(), nombre: id });

/** Documentos, correlativos y movimientos en memoria; el detalle arma referencias mínimas. */
export class RepositorioDocumentosEnMemoria implements RepositorioDocumentos {
  flujos = new Map<string, FlujoVigente>();
  filas: DocumentoFila[] = [];
  movimientos: MovimientoNuevo[] = [];
  secuencias = new Map<number, number>();
  /** Rol y oficina de la etapa que `detalle` devuelve como actual. */
  etapas = new Map<string, { areaId: string; rolId: string }>();
  paso = new Set<string>();

  async flujoVigenteTx(_tx: Transaccion, tipoId: string) {
    return this.flujos.get(tipoId) ?? null;
  }
  async siguienteCorrelativoTx(_tx: Transaccion, anio: number) {
    const siguiente = (this.secuencias.get(anio) ?? 0) + 1;
    this.secuencias.set(anio, siguiente);
    return siguiente;
  }
  async crearTx(_tx: Transaccion, d: DocumentoFila) {
    this.filas.push(structuredClone(d));
  }
  async insertarMovimientoTx(_tx: Transaccion, m: MovimientoNuevo) {
    this.movimientos.push(m);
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
    return this.filas.flatMap((f): Duplicado[] => {
      if (c.sha256 && f.pdfOrigenSha256 === c.sha256) {
        return [
          {
            id: f.id,
            numero: f.numero,
            motivo: 'PDF',
            confidencial: f.confidencial,
            creadoPor: f.creadoPor,
          },
        ];
      }
      const mismosDatos =
        f.categoria === 'VALOR'
          ? c.terceroId !== undefined && f.terceroId === c.terceroId && f.monto === c.monto
          : f.remitente?.toLowerCase() === c.remitente?.toLowerCase() &&
            f.asunto?.toLowerCase() === c.asunto?.toLowerCase();
      const iguales =
        f.tipoDocumentoId === c.tipoDocumentoId && mismosDatos && f.creadoEn >= c.desde;
      return iguales
        ? [
            {
              id: f.id,
              numero: f.numero,
              motivo: 'DATOS',
              confidencial: f.confidencial,
              creadoPor: f.creadoPor,
            },
          ]
        : [];
    });
  }
  private armar(f: DocumentoFila): DocumentoDetalle {
    const etapa = f.etapaActualId ? this.etapas.get(f.etapaActualId) : undefined;
    return {
      ...structuredClone(f),
      tipo: { ...ref(f.tipoDocumentoId), claseValor: null },
      subtipo: f.subtipoDocumentoId ? ref(f.subtipoDocumentoId) : null,
      tercero: f.terceroId
        ? {
            id: f.terceroId,
            tipoIdentificacion: 'RUC',
            identificacion: f.terceroId,
            razonSocial: f.terceroId,
          }
        : null,
      areaOrigen: ref(f.areaOrigenId),
      areaActual: f.areaActualId ? ref(f.areaActualId) : null,
      flujo: f.flujoId ? { id: f.flujoId, version: 1 } : null,
      etapaActual:
        f.etapaActualId && etapa
          ? {
              id: f.etapaActualId,
              orden: 1,
              nombre: 'Revisión',
              areaId: etapa.areaId,
              rolId: etapa.rolId,
              area: ref(etapa.areaId),
              rol: ref(etapa.rolId),
            }
          : null,
      responsable: f.responsableUsuarioId
        ? { id: f.responsableUsuarioId, nombreCompleto: f.responsableUsuarioId }
        : null,
      creadoPorUsuario: { id: f.creadoPor, nombreCompleto: f.creadoPor },
      actualizadoPorUsuario: { id: f.actualizadoPor, nombreCompleto: f.actualizadoPor },
    };
  }
  async detalle(id: string) {
    const f = this.filas.find((x) => x.id === id);
    return f ? this.armar(f) : null;
  }
  async detalleTx(_tx: Transaccion, id: string) {
    return this.detalle(id);
  }
  async actuoSobre(documentoId: string, usuarioId: string) {
    return this.movimientos.some((m) => m.documentoId === documentoId && m.usuarioId === usuarioId);
  }
  async pasoPorOficina(documentoId: string, areaId: string) {
    return this.paso.has(`${documentoId}:${areaId}`);
  }
  async actualizarTx(
    _tx: Transaccion,
    id: string,
    cambios: CambiosDocumento,
    actorId: string,
    ahora: Date,
  ) {
    Object.assign(
      this.filas.find((x) => x.id === id)!,
      cambios,
      {
        actualizadoPor: actorId,
        actualizadoEn: ahora,
      },
    );
  }
}
