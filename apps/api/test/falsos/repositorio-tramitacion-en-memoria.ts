import type { AccionTramite } from '@sgd/shared';
import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';
import type { DocumentoDetalle } from '../../src/aplicacion/documentos/puertos.js';
import type {
  CambioDeTramite,
  DocumentoEnCurso,
  EdicionDeLista,
  ElementoBandeja,
  EtapaConProblema,
  FlujoDeTramite,
  MovimientoDeLista,
  MovimientoDeTramite,
  MovimientoPrevio,
  NotificacionNueva,
  RepositorioTramitacion,
  UsuarioDeTramite,
} from '../../src/aplicacion/tramitacion/puertos.js';

/** Un documento, su flujo y quienes lo rodean, todo en memoria (docs/04 §3.3). */
export class RepositorioTramitacionEnMemoria implements RepositorioTramitacion {
  doc!: DocumentoDetalle;
  flujo!: FlujoDeTramite;
  readonly movimientos: MovimientoDeTramite[] = [];
  readonly notificaciones: NotificacionNueva[] = [];
  readonly usuarios = new Map<string, UsuarioDeTramite>();
  /** Jefe de cada oficina. */
  readonly jefes = new Map<string, string>();
  /** Usuarios con un rol en una oficina, por `area:rol`. */
  readonly porRol = new Map<string, string[]>();
  /** Usuarios de una oficina con `REGISTRO · EDITAR`. */
  readonly editores = new Map<string, string[]>();
  /** Documentos que tenía a cargo el usuario que se desactiva. */
  liberados: string[] = [];
  filas: ElementoBandeja[] = [];
  ultimoFiltro: unknown = null;
  /** Movimientos anteriores al documento, para la segregación. */
  previos: MovimientoPrevio[] = [];
  // Job de plazos y seguimiento.
  candado = true;
  enCurso: DocumentoEnCurso[] = [];
  plazos = new Map<string, { oficinaVenceEn: Date; semaforo: string }>();
  globales = new Map<string, string[]>();
  problemas: EtapaConProblema[] = [];
  lista: MovimientoDeLista[] = [];
  ediciones: EdicionDeLista[] = [];
  responsables = new Map<string, { id: string; nombreCompleto: string }[]>();
  acciones: AccionTramite[] = [];

  async tomarCandadoDelJobTx(): Promise<boolean> {
    return this.candado;
  }
  async documentosEnCursoTx(): Promise<DocumentoEnCurso[]> {
    return this.enCurso;
  }
  async actualizarPlazoTx(
    _tx: Transaccion,
    id: string,
    plazo: { oficinaVenceEn: Date; semaforo: string },
  ): Promise<void> {
    this.plazos.set(id, plazo);
  }
  async usuariosConPermisoGlobalTx(
    _tx: Transaccion,
    modulo: string,
    accion: string,
  ): Promise<string[]> {
    return this.globales.get(`${modulo}:${accion}`) ?? [];
  }
  async etapasConProblemaTx(): Promise<EtapaConProblema[]> {
    return this.problemas;
  }
  async flujoPorId(flujoId: string): Promise<FlujoDeTramite | null> {
    return this.flujo && this.flujo.id === flujoId ? this.flujo : null;
  }
  async movimientosDelDocumento(): Promise<MovimientoDeLista[]> {
    return this.lista;
  }
  async edicionesDelDocumento(): Promise<EdicionDeLista[]> {
    return this.ediciones;
  }
  async responsablesDeEtapa(areaId: string, rolId: string) {
    return this.responsables.get(`${areaId}:${rolId}`) ?? [];
  }
  async accionesDelDocumento(): Promise<AccionTramite[]> {
    return this.acciones;
  }

  async bloquearTx(): Promise<void> {}
  async flujoTx(_tx: Transaccion, flujoId: string): Promise<FlujoDeTramite | null> {
    return this.flujo && this.flujo.id === flujoId ? this.flujo : null;
  }
  async movimientosTx(): Promise<MovimientoPrevio[]> {
    return [
      ...this.previos,
      ...this.movimientos.map((m) => ({ accion: m.accion, usuarioId: m.usuarioId })),
    ];
  }
  async usuarioTx(_tx: Transaccion, id: string): Promise<UsuarioDeTramite | null> {
    return this.usuarios.get(id) ?? null;
  }
  async usuariosConRolTx(_tx: Transaccion, areaId: string, rolId: string): Promise<string[]> {
    return this.porRol.get(`${areaId}:${rolId}`) ?? [];
  }
  async usuariosConPermisoTx(_tx: Transaccion, areaId: string): Promise<string[]> {
    return this.editores.get(areaId) ?? [];
  }
  async jefeDeOficinaTx(_tx: Transaccion, areaId: string): Promise<string | null> {
    return this.jefes.get(areaId) ?? null;
  }
  async jefeDeOficina(areaId: string): Promise<string | null> {
    return this.jefes.get(areaId) ?? null;
  }
  async areasTx(_tx: Transaccion, ids: string[]) {
    return ids.map((id) => ({ id, codigo: id.toUpperCase(), nombre: id }));
  }
  async candidatosDeReasignacion(rolId: string | null) {
    return [{ id: rolId ?? 'editor', nombreCompleto: 'Candidato', areaCodigo: 'LEG' }];
  }
  async aplicarTx(
    _tx: Transaccion,
    _id: string,
    cambio: CambioDeTramite,
    actorId: string,
    ahora: Date,
  ): Promise<void> {
    Object.assign(this.doc, cambio, { actualizadoPor: actorId, actualizadoEn: ahora });
    const e = this.flujo.etapas.find((x) => x.id === cambio.etapaActualId);
    this.doc.etapaActual = e
      ? {
          id: e.id,
          orden: e.orden,
          nombre: e.nombre,
          areaId: e.areaId,
          rolId: e.rolId,
          area: { id: e.areaId, codigo: e.areaId, nombre: e.areaId },
          rol: { id: e.rolId, codigo: e.rolId, nombre: e.rolId },
        }
      : null;
  }
  async insertarMovimientoTx(_tx: Transaccion, m: MovimientoDeTramite): Promise<void> {
    this.movimientos.push(m);
  }
  async notificarTx(_tx: Transaccion, n: NotificacionNueva[]): Promise<void> {
    this.notificaciones.push(...n);
  }
  async liberarDeUsuarioTx(): Promise<string[]> {
    return this.liberados;
  }
  consultas: unknown[] = [];
  async consultar(filtro: unknown): Promise<ElementoBandeja[]> {
    this.consultas.push(filtro);
    return this.filas;
  }
  async bandeja(filtro: unknown): Promise<ElementoBandeja[]> {
    this.ultimoFiltro = filtro;
    return this.filas;
  }
}
