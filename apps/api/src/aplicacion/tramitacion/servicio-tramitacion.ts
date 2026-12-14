import type { AccionTramite, CategoriaDocumento, EstadoDocumento } from '@sgd/shared';
import { calcularVencimiento } from '../../dominio/documentos/plazo.js';
import {
  aprobadorDeLaEtapaAnterior,
  etapaAplica,
  siguienteEtapa,
} from '../../dominio/documentos/tramitacion.js';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { Reloj } from '../autenticacion/puertos.js';
import type { Bitacora, Transaccion, UnidadDeTrabajo } from '../bitacora/puertos.js';
import type { RepositorioConfiguracion } from '../configuracion/puertos.js';
import type { DocumentoDetalle, RepositorioDocumentos } from '../documentos/puertos.js';
import type { ActorDocumento, ServicioDocumentos } from '../documentos/servicio-documentos.js';
import {
  ErrorDeRegla,
  ErrorDeTransicion,
  ErrorDeValidacion,
  ErrorNoEncontrado,
  ErrorSinPermiso,
  type DetalleError,
} from '../errores.js';
import type {
  CambioDeTramite,
  ElementoBandeja,
  EtapaDeTramite,
  FiltroBandeja,
  FlujoDeTramite,
  MovimientoDeTramite,
  NotificacionNueva,
  RepositorioTramitacion,
} from './puertos.js';

export type DependenciasTramitacion = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  documentos: Pick<RepositorioDocumentos, 'detalle' | 'detalleTx' | 'pasoPorOficina'>;
  tramitacion: RepositorioTramitacion;
  motivos: Pick<RepositorioConfiguracion, 'motivoTx'>;
  /** El detalle que el usuario puede ver; si no, `404` (BR-62). */
  detalleVisible: ServicioDocumentos['detalle'];
  reloj: Reloj;
  feriadosActivos: () => Promise<Set<string>>;
  plazoOficinaDias: () => Promise<number>;
  nuevoId: () => string;
};

export type MovimientoPresentado = {
  id: string;
  accion: AccionTramite;
  etapa: { orden: number; nombre: string } | null;
  area: { codigo: string; nombre: string } | null;
  etapaDestino: { orden: number; nombre: string } | null;
  usuarioDestino: { id: string; nombreCompleto: string } | null;
  motivo: { id: string; tipo: string; codigo: string; descripcion: string } | null;
  estadoAnterior: EstadoDocumento | null;
  estadoNuevo: EstadoDocumento;
  comentario: string | null;
  usuario: { id: string; nombreCompleto: string };
  ocurridoEn: Date;
  duracionOficinaSeg: number | null;
  vencido: boolean;
};

export type ResultadoAccion = { documento: DocumentoDetalle; movimiento: MovimientoPresentado };

type PermisoAccion =
  'APROBAR' | 'RECHAZAR' | 'DEVOLVER' | 'REENVIAR' | 'REASIGNAR' | 'ARCHIVAR' | 'ANULAR';

/** Tope de filas que se leen antes de filtrar por permisos y paginar la bandeja. */
const TOPE_BANDEJA = 500;
const DIA_SEG = 1000;

const detalle = (campo: string, codigo: string, mensaje: string, regla?: string): DetalleError => ({
  campo,
  codigo,
  mensaje,
  ...(regla ? { regla } : {}),
});

/** El valor de una clave de `camposRequeridos`: columna base (BR-20) o campo adicional. */
function valorDeCampo(doc: DocumentoDetalle, clave: string): unknown {
  switch (clave) {
    case 'remitente':
      return doc.remitente;
    case 'destinatario':
      return doc.destinatario;
    case 'asunto':
      return doc.asunto;
    case 'monto':
      return doc.monto;
    case 'tercero_id':
      return doc.terceroId;
    case 'subtipo_documento_id':
      return doc.subtipoDocumentoId;
    case 'descripcion':
      return doc.descripcion;
    case 'fecha_vencimiento':
      return doc.fechaVencimiento;
    default:
      return doc.datosExtra[clave];
  }
}

const vacio = (v: unknown) =>
  v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

export function crearServicioTramitacion(deps: DependenciasTramitacion) {
  const { unidadDeTrabajo, documentos, tramitacion, reloj, nuevoId } = deps;

  /** Lo que se hace en una acción, ya con el documento bloqueado y releído. */
  type Contexto = {
    tx: Transaccion;
    doc: DocumentoDetalle;
    flujo: FlujoDeTramite;
    etapa: EtapaDeTramite | null;
    actor: ActorDocumento;
    ahora: Date;
    plazo: number;
    feriados: Set<string>;
  };
  type Resultado = {
    cambio: CambioDeTramite;
    movimiento: Omit<
      MovimientoDeTramite,
      | 'id'
      | 'documentoId'
      | 'usuarioId'
      | 'ocurridoEn'
      | 'duracionOficinaSeg'
      | 'vencido'
      | 'estadoAnterior'
    >;
    avisos: { usuariosIds: string[]; tipo: NotificacionNueva['tipo'] }[];
    /** Para la bitácora. */
    despues: Record<string, string | number | boolean | null>;
  };

  const esTerminal = (e: EstadoDocumento) =>
    e === 'FINALIZADO' || e === 'RECHAZADO' || e === 'ARCHIVADO' || e === 'ANULADO';

  const terminal = (estado: EstadoDocumento): CambioDeTramite => ({
    estado,
    areaActualId: null,
    responsableUsuarioId: null,
    etapaActualId: null,
    oficinaIngresoEn: null,
    oficinaVenceEn: null,
    semaforo: null,
  });

  /** El documento entra en una oficina: el plazo de 30 días hábiles empieza ahora (BR-45, BR-49). */
  function entraEn(
    c: Contexto,
    estado: 'EN_TRAMITE' | 'DEVUELTO',
    areaId: string,
    etapaId: string | null,
    responsable: string | null,
  ): CambioDeTramite {
    return {
      estado,
      areaActualId: areaId,
      responsableUsuarioId: responsable,
      etapaActualId: etapaId,
      oficinaIngresoEn: c.ahora,
      oficinaVenceEn: calcularVencimiento(c.ahora, c.plazo, c.feriados),
      semaforo: 'EN_TIEMPO',
    };
  }

  /** `403` cuando el usuario no es quien debe actuar sobre la etapa (BR-36). */
  function exigeActuarEnEtapa(c: Contexto): EtapaDeTramite {
    if (!c.etapa) throw new ErrorDeTransicion('BR-35', 'El documento no está en una etapa.');
    const { doc, etapa, actor } = c;
    const autorizado = doc.responsableUsuarioId
      ? doc.responsableUsuarioId === actor.usuarioId
      : actor.areaId === etapa.areaId && actor.rolesIds.includes(etapa.rolId);
    if (!autorizado) {
      throw new ErrorSinPermiso(
        'No le corresponde actuar sobre la etapa actual de este documento.',
      );
    }
    return etapa;
  }

  const motivoDe = async (
    c: Contexto,
    entrada: Record<string, unknown>,
    tipo: string,
    sujeto: string,
  ) => {
    const id = typeof entrada.motivoId === 'string' ? entrada.motivoId : null;
    const motivo = id ? await deps.motivos.motivoTx(c.tx, id).catch(() => null) : null;
    if (!motivo || !motivo.activo || motivo.tipo !== tipo) {
      throw new ErrorDeValidacion(
        [detalle('motivoId', 'requerido', `${sujeto} exige un motivo.`)],
        `${sujeto} exige un motivo`,
      );
    }
    return motivo;
  };

  const comentarioDe = (entrada: Record<string, unknown>) =>
    typeof entrada.comentario === 'string' && entrada.comentario.trim()
      ? entrada.comentario.trim()
      : null;

  const exigeComentario = (comentario: string | null, sujeto: string) => {
    if (!comentario) {
      throw new ErrorDeValidacion(
        [detalle('comentario', 'requerido', `${sujeto} exige un comentario.`)],
        `${sujeto} exige un comentario`,
      );
    }
    return comentario;
  };

  async function segregacion(c: Contexto, usuarioId: string): Promise<string | null> {
    if (c.doc.categoria === 'VALOR' && c.doc.creadoPor === usuarioId) {
      return 'Segregación de funciones: registró el documento';
    }
    const movs = await tramitacion.movimientosTx(c.tx, c.doc.id);
    if (aprobadorDeLaEtapaAnterior(movs) === usuarioId) {
      return 'Segregación de funciones: aprobó la etapa anterior';
    }
    return null;
  }

  async function aprobar(c: Contexto, entrada: Record<string, unknown>): Promise<Resultado> {
    const etapa = exigeActuarEnEtapa(c);
    const impedido = await segregacion(c, c.actor.usuarioId);
    if (impedido) throw new ErrorSinPermiso(impedido);
    const comentario = comentarioDe(entrada);
    if (etapa.requiereComentario && !comentario) {
      throw new ErrorDeRegla('BR-33', 'La etapa exige un comentario');
    }
    for (const clave of etapa.camposRequeridos) {
      if (vacio(valorDeCampo(c.doc, clave))) {
        throw new ErrorDeRegla('BR-33', `Falta el campo requerido ${clave}`);
      }
    }
    const siguiente = siguienteEtapa(c.flujo.etapas, c.flujo.umbrales, c.doc.monto, etapa.orden);
    if (!siguiente) {
      return {
        cambio: terminal('FINALIZADO'),
        movimiento: movimientoBase(etapa, 'APROBAR', 'FINALIZADO', comentario),
        avisos: [{ usuariosIds: [c.doc.creadoPor], tipo: 'FINALIZADO' }],
        despues: { estado: 'FINALIZADO', etapaId: null },
      };
    }
    const mismaOficina = siguiente.areaId === etapa.areaId;
    const cambio: CambioDeTramite = mismaOficina
      ? {
          estado: 'EN_TRAMITE',
          areaActualId: siguiente.areaId,
          responsableUsuarioId: null,
          etapaActualId: siguiente.id,
          oficinaIngresoEn: c.doc.oficinaIngresoEn,
          oficinaVenceEn: c.doc.oficinaVenceEn,
          semaforo: c.doc.semaforo,
        }
      : entraEn(c, 'EN_TRAMITE', siguiente.areaId, siguiente.id, null);
    return {
      cambio,
      movimiento: movimientoBase(etapa, 'APROBAR', 'EN_TRAMITE', comentario),
      avisos: [
        {
          usuariosIds: await tramitacion.usuariosConRolTx(c.tx, siguiente.areaId, siguiente.rolId),
          tipo: 'ASIGNADO',
        },
      ],
      despues: { estado: 'EN_TRAMITE', etapaId: siguiente.id },
    };
  }

  const movimientoBase = (
    etapa: EtapaDeTramite | null,
    accion: AccionTramite,
    estadoNuevo: EstadoDocumento,
    comentario: string | null,
    extra: Partial<Resultado['movimiento']> = {},
  ): Resultado['movimiento'] => ({
    etapaId: etapa?.id ?? null,
    areaId: etapa?.areaId ?? null,
    accion,
    etapaDestinoId: null,
    usuarioDestinoId: null,
    motivoId: null,
    estadoNuevo,
    comentario,
    ...extra,
  });

  async function rechazar(c: Contexto, entrada: Record<string, unknown>): Promise<Resultado> {
    const etapa = exigeActuarEnEtapa(c);
    const motivo = await motivoDe(c, entrada, 'RECHAZO', 'El rechazo');
    const comentario = exigeComentario(comentarioDe(entrada), 'El rechazo');
    return {
      cambio: terminal('RECHAZADO'),
      movimiento: movimientoBase(etapa, 'RECHAZAR', 'RECHAZADO', comentario, {
        motivoId: motivo.id,
      }),
      avisos: [{ usuariosIds: [c.doc.creadoPor], tipo: 'RECHAZADO' }],
      despues: { estado: 'RECHAZADO', motivoId: motivo.id },
    };
  }

  async function devolver(c: Contexto, entrada: Record<string, unknown>): Promise<Resultado> {
    const etapa = exigeActuarEnEtapa(c);
    const motivo = await motivoDe(c, entrada, 'DEVOLUCION', 'La devolución');
    const comentario = exigeComentario(comentarioDe(entrada), 'La devolución');
    if (!('etapaDestinoId' in entrada) || entrada.etapaDestinoId === undefined) {
      throw new ErrorDeValidacion(
        [detalle('etapaDestinoId', 'requerido', 'La devolución exige un destino.')],
        'La devolución exige un destino',
      );
    }
    const base = { motivoId: motivo.id };
    if (entrada.etapaDestinoId === null) {
      // A la oficina de origen: queda a cargo del registrador si sigue activo (BR-35, BR-41).
      const registrador = await tramitacion.usuarioTx(c.tx, c.doc.creadoPor);
      const responsable = registrador?.activo ? registrador.id : null;
      return {
        cambio: entraEn(c, 'DEVUELTO', c.doc.areaOrigenId, null, responsable),
        movimiento: movimientoBase(etapa, 'DEVOLVER', 'DEVUELTO', comentario, base),
        avisos: [
          {
            usuariosIds: responsable
              ? [responsable]
              : await tramitacion.usuariosConPermisoTx(
                  c.tx,
                  c.doc.areaOrigenId,
                  'REGISTRO',
                  'EDITAR',
                ),
            tipo: 'DEVUELTO',
          },
        ],
        despues: { estado: 'DEVUELTO', etapaId: null, responsableId: responsable },
      };
    }
    const destino = c.flujo.etapas.find((e) => e.id === entrada.etapaDestinoId);
    if (
      !destino ||
      destino.orden >= etapa.orden ||
      !etapaAplica(destino, c.flujo.umbrales, c.doc.monto)
    ) {
      throw new ErrorDeValidacion(
        [
          detalle(
            'etapaDestinoId',
            'no_permitido',
            'Solo se puede devolver a una etapa anterior a la actual o a la oficina de origen.',
            'BR-35',
          ),
        ],
        'Debe elegir una etapa anterior o la oficina de origen',
      );
    }
    return {
      cambio: entraEn(c, 'DEVUELTO', destino.areaId, destino.id, null),
      movimiento: movimientoBase(etapa, 'DEVOLVER', 'DEVUELTO', comentario, {
        ...base,
        etapaDestinoId: destino.id,
      }),
      avisos: [
        {
          usuariosIds: await tramitacion.usuariosConRolTx(c.tx, destino.areaId, destino.rolId),
          tipo: 'DEVUELTO',
        },
      ],
      despues: { estado: 'DEVUELTO', etapaId: destino.id },
    };
  }

  /** ¿Le toca el documento devuelto al usuario? (BR-35, BR-41, BR-52). */
  function aCargo(doc: DocumentoDetalle, actor: ActorDocumento, puedeEditar: boolean): boolean {
    if (doc.responsableUsuarioId) return doc.responsableUsuarioId === actor.usuarioId;
    if (!doc.etapaActual) return puedeEditar && actor.areaId === doc.areaOrigenId;
    return (
      actor.areaId === doc.etapaActual.areaId && actor.rolesIds.includes(doc.etapaActual.rolId)
    );
  }

  async function reenviar(
    c: Contexto,
    entrada: Record<string, unknown>,
    permisos: PermisosEfectivos,
  ): Promise<Resultado> {
    const puedeEditar = permisos.permite('REGISTRO', 'EDITAR', alcanceDe(c.doc, c.actor));
    if (!aCargo(c.doc, c.actor, puedeEditar)) {
      throw new ErrorSinPermiso('El documento no está a su cargo.');
    }
    const comentario = comentarioDe(entrada);
    // Entra en la etapa de destino, o en la primera que aplique si venía de la oficina de origen;
    // si la de destino era una adicional que ya no aplica, en la siguiente que aplique (BR-38).
    const previa = c.etapa;
    const destino = previa
      ? etapaAplica(previa, c.flujo.umbrales, c.doc.monto)
        ? previa
        : siguienteEtapa(c.flujo.etapas, c.flujo.umbrales, c.doc.monto, previa.orden)
      : siguienteEtapa(c.flujo.etapas, c.flujo.umbrales, c.doc.monto, 0);
    if (!destino) throw new ErrorDeRegla('BR-38', 'Ninguna etapa del flujo aplica al documento.');
    return {
      cambio: entraEn(c, 'EN_TRAMITE', destino.areaId, destino.id, null),
      movimiento: movimientoBase(destino, 'REENVIAR', 'EN_TRAMITE', comentario),
      avisos: [
        {
          usuariosIds: await tramitacion.usuariosConRolTx(c.tx, destino.areaId, destino.rolId),
          tipo: 'ASIGNADO',
        },
      ],
      despues: { estado: 'EN_TRAMITE', etapaId: destino.id },
    };
  }

  async function reasignar(c: Contexto, entrada: Record<string, unknown>): Promise<Resultado> {
    const { doc, actor } = c;
    if (!doc.areaActualId)
      throw new ErrorDeTransicion('BR-41', 'El documento no está en una oficina.');
    const jefe = await tramitacion.jefeDeOficinaTx(c.tx, doc.areaActualId);
    if (jefe !== actor.usuarioId) {
      throw new ErrorSinPermiso('Solo el jefe de la oficina actual puede asignar el documento.');
    }
    const destinoId = entrada.usuarioDestinoId;
    const destino =
      typeof destinoId === 'string'
        ? await tramitacion.usuarioTx(c.tx, destinoId).catch(() => null)
        : null;
    if (!destino || !destino.activo) {
      throw new ErrorDeValidacion(
        [detalle('usuarioDestinoId', 'no_existe', 'El usuario no existe o está inactivo.')],
        'El usuario de destino no existe o está inactivo',
      );
    }
    if (c.etapa) {
      if (!destino.rolesIds.includes(c.etapa.rolId)) {
        throw new ErrorDeValidacion(
          [
            detalle(
              'usuarioDestinoId',
              'no_permitido',
              'El usuario no tiene el rol de la etapa.',
              'BR-41',
            ),
          ],
          'El usuario de destino no tiene el rol de la etapa',
        );
      }
      const impedido = doc.estado === 'EN_TRAMITE' ? await segregacion(c, destino.id) : null;
      if (impedido) throw new ErrorDeRegla('BR-37', impedido);
    } else {
      const editores = await tramitacion.usuariosConPermisoTx(
        c.tx,
        doc.areaOrigenId,
        'REGISTRO',
        'EDITAR',
      );
      if (!editores.includes(destino.id)) {
        throw new ErrorDeValidacion(
          [
            detalle(
              'usuarioDestinoId',
              'no_permitido',
              'El usuario no es de la oficina de origen con REGISTRO · EDITAR.',
              'BR-41',
            ),
          ],
          'El usuario de destino no puede corregir el documento',
        );
      }
    }
    return {
      // Reasignar no reinicia el plazo (BR-49): solo cambia el responsable.
      cambio: {
        estado: doc.estado,
        areaActualId: doc.areaActualId,
        responsableUsuarioId: destino.id,
        etapaActualId: doc.etapaActualId,
        oficinaIngresoEn: doc.oficinaIngresoEn,
        oficinaVenceEn: doc.oficinaVenceEn,
        semaforo: doc.semaforo,
      },
      movimiento: movimientoBase(c.etapa, 'REASIGNAR', doc.estado, comentarioDe(entrada), {
        usuarioDestinoId: destino.id,
        areaId: doc.areaActualId,
      }),
      avisos: [{ usuariosIds: [destino.id], tipo: 'ASIGNADO' }],
      despues: { estado: doc.estado, responsableId: destino.id },
    };
  }

  /**
   * Anular (BR-03, BR-51): quien tenga `TRAMITACION · ANULAR` sobre el documento, en cualquier
   * etapa; el motivo del catálogo y el comentario quedan en el movimiento. El número se conserva.
   */
  async function anular(c: Contexto, entrada: Record<string, unknown>): Promise<Resultado> {
    const motivo = await motivoDe(c, entrada, 'ANULACION', 'La anulación');
    const comentario = exigeComentario(comentarioDe(entrada), 'La anulación');
    return {
      cambio: terminal('ANULADO'),
      movimiento: movimientoBase(c.etapa, 'ANULAR', 'ANULADO', comentario, { motivoId: motivo.id }),
      avisos: [{ usuariosIds: [c.doc.creadoPor], tipo: 'ANULADO' }],
      despues: { estado: 'ANULADO', motivoId: motivo.id },
    };
  }

  function archivar(c: Contexto, entrada: Record<string, unknown>): Resultado {
    return {
      cambio: terminal('ARCHIVADO'),
      movimiento: movimientoBase(null, 'ARCHIVAR', 'ARCHIVADO', comentarioDe(entrada)),
      avisos: [],
      despues: { estado: 'ARCHIVADO' },
    };
  }

  const alcanceDe = (doc: DocumentoDetalle, actor: ActorDocumento, enOficina = false) =>
    ({
      clase: 'documento',
      categoria: doc.categoria,
      tipoDocumentoId: doc.tipoDocumentoId,
      esDeLaOficina:
        enOficina ||
        (actor.areaId !== null &&
          (actor.areaId === doc.areaActualId || actor.areaId === doc.areaOrigenId)),
    }) as const;

  const ESTADO_ORIGEN: Record<PermisoAccion, EstadoDocumento[]> = {
    APROBAR: ['EN_TRAMITE'],
    RECHAZAR: ['EN_TRAMITE'],
    DEVOLVER: ['EN_TRAMITE'],
    REENVIAR: ['DEVUELTO'],
    REASIGNAR: ['EN_TRAMITE', 'DEVUELTO'],
    ARCHIVAR: ['FINALIZADO'],
    ANULAR: ['EN_TRAMITE', 'DEVUELTO'],
  };

  async function ejecutar(
    accion: PermisoAccion,
    id: string,
    categoria: CategoriaDocumento,
    entrada: Record<string, unknown>,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<ResultadoAccion> {
    // BR-62: el documento que no puede ver «no existe»; después, el permiso con su alcance.
    const visto = await deps.detalleVisible(id, categoria, actor, permisos);
    const enOficina =
      actor.areaId !== null &&
      (actor.areaId === visto.areaActualId ||
        actor.areaId === visto.areaOrigenId ||
        (await documentos.pasoPorOficina(visto.id, actor.areaId)));
    if (!permisos.permite('TRAMITACION', accion, alcanceDe(visto, actor, enOficina))) {
      throw new ErrorSinPermiso('No tiene permiso para esta acción sobre el documento.');
    }
    const feriados = await deps.feriadosActivos();
    const plazo = await deps.plazoOficinaDias();

    const movimiento = await unidadDeTrabajo.ejecutar(async (tx: Transaccion) => {
      await tramitacion.bloquearTx(tx, id);
      const doc = await documentos.detalleTx(tx, id);
      if (!doc) throw new ErrorNoEncontrado('El documento no existe.');
      if (!ESTADO_ORIGEN[accion].includes(doc.estado)) {
        throw new ErrorDeTransicion(
          'BR-40',
          accion === 'ANULAR' && doc.estado === 'FINALIZADO'
            ? 'Un documento finalizado no se puede anular'
            : esTerminal(doc.estado) && doc.estado !== 'FINALIZADO'
              ? `El documento está ${doc.estado} y es un estado terminal.`
              : `La acción no se puede hacer con el documento en estado ${doc.estado}.`,
        );
      }
      const flujo = doc.flujoId ? await tramitacion.flujoTx(tx, doc.flujoId) : null;
      if (!flujo) throw new ErrorDeTransicion('BR-30', 'El documento no tiene un flujo.');
      const ahora = reloj.ahora();
      const c: Contexto = {
        tx,
        doc,
        flujo,
        etapa: flujo.etapas.find((e) => e.id === doc.etapaActualId) ?? null,
        actor,
        ahora,
        plazo,
        feriados,
      };
      const r: Resultado =
        accion === 'APROBAR'
          ? await aprobar(c, entrada)
          : accion === 'RECHAZAR'
            ? await rechazar(c, entrada)
            : accion === 'DEVOLVER'
              ? await devolver(c, entrada)
              : accion === 'REENVIAR'
                ? await reenviar(c, entrada, permisos)
                : accion === 'REASIGNAR'
                  ? await reasignar(c, entrada)
                  : accion === 'ANULAR'
                    ? await anular(c, entrada)
                    : archivar(c, entrada);

      const duracion = doc.oficinaIngresoEn
        ? Math.max(0, Math.floor((ahora.getTime() - doc.oficinaIngresoEn.getTime()) / DIA_SEG))
        : null;
      const m: MovimientoDeTramite = {
        ...r.movimiento,
        id: nuevoId(),
        documentoId: id,
        estadoAnterior: doc.estado,
        usuarioId: actor.usuarioId,
        ocurridoEn: ahora,
        duracionOficinaSeg: duracion,
        vencido: doc.oficinaVenceEn ? ahora.getTime() > doc.oficinaVenceEn.getTime() : false,
      };
      await tramitacion.aplicarTx(tx, id, r.cambio, actor.usuarioId, ahora);
      await tramitacion.insertarMovimientoTx(tx, m);
      const vistos = new Set<string>();
      const avisos: NotificacionNueva[] = [];
      for (const a of r.avisos) {
        for (const usuarioId of a.usuariosIds) {
          if (vistos.has(`${a.tipo}:${usuarioId}`)) continue;
          vistos.add(`${a.tipo}:${usuarioId}`);
          avisos.push({ id: nuevoId(), usuarioId, documentoId: id, tipo: a.tipo, creadaEn: ahora });
        }
      }
      await tramitacion.notificarTx(tx, avisos);
      await deps.bitacora.registrar(
        tx,
        {
          usuarioId: actor.usuarioId,
          accion: `documento.${accion.toLowerCase()}`,
          entidad: 'documento',
          entidadId: id,
          documentoId: id,
          antes: {
            estado: doc.estado,
            etapaId: doc.etapaActualId,
            responsableId: doc.responsableUsuarioId,
          },
          despues: {
            ...r.despues,
            ...(m.motivoId ? { motivoId: m.motivoId } : {}),
            ...(m.usuarioDestinoId ? { usuarioDestinoId: m.usuarioDestinoId } : {}),
            ...(m.comentario ? { comentario: m.comentario } : {}),
          },
        },
        actor.contexto,
      );

      const areas = await tramitacion.areasTx(
        tx,
        [m.areaId].filter((x): x is string => x !== null),
      );
      const quien = await tramitacion.usuarioTx(tx, actor.usuarioId);
      const motivo = m.motivoId ? await deps.motivos.motivoTx(tx, m.motivoId) : null;
      const destinoU = m.usuarioDestinoId
        ? await tramitacion.usuarioTx(tx, m.usuarioDestinoId)
        : null;
      const orden = (eid: string | null) => {
        const e = flujo.etapas.find((x) => x.id === eid);
        return e ? { orden: e.orden, nombre: e.nombre } : null;
      };
      const area = areas[0];
      const presentado: MovimientoPresentado = {
        id: m.id,
        accion: m.accion,
        etapa: orden(m.etapaId),
        area: area ? { codigo: area.codigo, nombre: area.nombre } : null,
        etapaDestino: orden(m.etapaDestinoId),
        usuarioDestino: destinoU
          ? { id: destinoU.id, nombreCompleto: destinoU.nombreCompleto }
          : null,
        motivo: motivo
          ? {
              id: motivo.id,
              tipo: motivo.tipo,
              codigo: motivo.codigo,
              descripcion: motivo.descripcion,
            }
          : null,
        estadoAnterior: m.estadoAnterior,
        estadoNuevo: m.estadoNuevo,
        comentario: m.comentario,
        usuario: { id: actor.usuarioId, nombreCompleto: quien?.nombreCompleto ?? '' },
        ocurridoEn: m.ocurridoEn,
        duracionOficinaSeg: m.duracionOficinaSeg,
        vencido: m.vencido,
      };
      return presentado;
    });
    // Tras la acción el usuario puede dejar de ver el documento: se devuelve el estado final.
    const documento = await documentos.detalle(id);
    return { documento: documento!, movimiento };
  }

  /** Acciones de trámite que el usuario puede hacer hoy sobre el documento (docs/05 §4.1). */
  async function accionesDisponibles(
    doc: DocumentoDetalle,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<string[]> {
    const alcance = alcanceDe(doc, actor);
    const puede = (a: PermisoAccion) => permisos.permite('TRAMITACION', a, alcance);
    const acciones: string[] = [];
    const etapa = doc.etapaActual;
    const lePertenece = etapa
      ? doc.responsableUsuarioId
        ? doc.responsableUsuarioId === actor.usuarioId
        : actor.areaId === etapa.areaId && actor.rolesIds.includes(etapa.rolId)
      : false;
    if (doc.estado === 'EN_TRAMITE' && lePertenece) {
      for (const a of ['APROBAR', 'RECHAZAR', 'DEVOLVER'] as const) if (puede(a)) acciones.push(a);
    }
    if (doc.estado === 'DEVUELTO') {
      const puedeEditar = permisos.permite('REGISTRO', 'EDITAR', alcance);
      if (puede('REENVIAR') && aCargo(doc, actor, puedeEditar)) acciones.push('REENVIAR');
    }
    if (
      (doc.estado === 'EN_TRAMITE' || doc.estado === 'DEVUELTO') &&
      doc.areaActualId &&
      puede('REASIGNAR') &&
      (await tramitacion.jefeDeOficina(doc.areaActualId)) === actor.usuarioId
    ) {
      acciones.push('REASIGNAR');
    }
    if (doc.estado === 'FINALIZADO' && puede('ARCHIVAR')) acciones.push('ARCHIVAR');
    if ((doc.estado === 'EN_TRAMITE' || doc.estado === 'DEVUELTO') && puede('ANULAR'))
      acciones.push('ANULAR');
    return acciones;
  }

  /**
   * Bandeja de lo que espera una acción del usuario (BR-35, BR-36, BR-41, BR-47). Se filtra por
   * los permisos del usuario sobre cada tipo y oficina antes de paginar (BR-65).
   */
  async function bandeja(
    filtro: Omit<FiltroBandeja, 'usuarioId' | 'areaId' | 'rolesIds' | 'puedeEditar'>,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<ElementoBandeja[]> {
    const modulo = filtro.vista === 'devueltos' ? 'REGISTRO' : 'TRAMITACION';
    // La vista de oficina muestra todo lo que hay en ella: es solo de su jefe (BR-41, BR-65).
    if (filtro.vista === 'oficina') {
      const puedeReasignar = permisos.permite('TRAMITACION', 'REASIGNAR', {
        clase: 'documento',
        categoria: filtro.categoria,
        esDeLaOficina: true,
      });
      const esJefe =
        actor.areaId !== null &&
        (await tramitacion.jefeDeOficina(actor.areaId)) === actor.usuarioId;
      if (!puedeReasignar || !esJefe) {
        throw new ErrorSinPermiso('La vista de la oficina es solo para su jefe.');
      }
    }
    const filas = await tramitacion.bandeja(
      {
        ...filtro,
        usuarioId: actor.usuarioId,
        areaId: actor.areaId,
        rolesIds: actor.rolesIds,
        puedeEditar: permisos.permite('REGISTRO', 'EDITAR', {
          clase: 'documento',
          categoria: filtro.categoria,
          esDeLaOficina: true,
        }),
      },
      TOPE_BANDEJA,
    );
    const visibles: ElementoBandeja[] = [];
    for (const f of filas) {
      const permitido = permisos.permite(modulo, 'VER', {
        clase: 'documento',
        categoria: f.categoria,
        tipoDocumentoId: f.tipoDocumentoId,
        esDeLaOficina:
          actor.areaId !== null &&
          (actor.areaId === f.areaActualId || actor.areaId === f.areaOrigenId),
      });
      if (!permitido) continue;
      // Un documento confidencial solo lo ve quien podría abrir su detalle (BR-08, BR-62).
      if (f.confidencial) {
        try {
          await deps.detalleVisible(f.id, f.categoria, actor, permisos);
        } catch (error) {
          if (error instanceof ErrorNoEncontrado) continue;
          throw error;
        }
      }
      visibles.push(f);
    }
    return visibles;
  }

  /**
   * Un usuario se desactiva: sus documentos a cargo vuelven a la bandeja de la oficina o, si
   * estaban devueltos a la oficina de origen, a los usuarios de esa oficina con editar (BR-41).
   */
  async function liberarDeUsuario(
    tx: Transaccion,
    usuarioId: string,
    actor: ActorDocumento['usuarioId'],
    contexto: Parameters<Bitacora['registrar']>[2],
  ): Promise<void> {
    const ids = await tramitacion.liberarDeUsuarioTx(tx, usuarioId, actor, reloj.ahora());
    for (const id of ids) {
      await deps.bitacora.registrar(
        tx,
        {
          usuarioId: actor,
          accion: 'documento.liberar',
          entidad: 'documento',
          entidadId: id,
          documentoId: id,
          antes: { responsableId: usuarioId },
          despues: { responsableId: null },
        },
        contexto,
      );
    }
  }

  /** A quién puede reasignar el jefe el documento (BR-41). */
  async function reasignables(
    id: string,
    categoria: CategoriaDocumento,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ) {
    const doc = await deps.detalleVisible(id, categoria, actor, permisos);
    if (
      !doc.areaActualId ||
      (await tramitacion.jefeDeOficina(doc.areaActualId)) !== actor.usuarioId
    ) {
      throw new ErrorSinPermiso('Solo el jefe de la oficina actual puede asignar el documento.');
    }
    return tramitacion.candidatosDeReasignacion(doc.etapaActual?.rolId ?? null, doc.areaOrigenId);
  }

  /** Etapas anteriores a las que se puede devolver el documento; la oficina de origen va aparte (BR-35). */
  async function destinosDeDevolucion(
    id: string,
    categoria: CategoriaDocumento,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ) {
    const doc = await deps.detalleVisible(id, categoria, actor, permisos);
    const actual = doc.etapaActual;
    if (!actual || !doc.flujoId) return [];
    const flujoId = doc.flujoId;
    const flujo = await unidadDeTrabajo.ejecutar((tx) => tramitacion.flujoTx(tx, flujoId));
    if (!flujo) return [];
    return flujo.etapas
      .filter((e) => e.orden < actual.orden && etapaAplica(e, flujo.umbrales, doc.monto))
      .map((e) => ({ id: e.id, orden: e.orden, nombre: e.nombre }));
  }

  return {
    destinosDeDevolucion,
    reasignables,
    accionesDisponibles,
    bandeja,
    liberarDeUsuario,
    aprobar: (
      id: string,
      categoria: CategoriaDocumento,
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) => ejecutar('APROBAR', id, categoria, entrada, actor, permisos),
    rechazar: (
      id: string,
      categoria: CategoriaDocumento,
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) => ejecutar('RECHAZAR', id, categoria, entrada, actor, permisos),
    devolver: (
      id: string,
      categoria: CategoriaDocumento,
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) => ejecutar('DEVOLVER', id, categoria, entrada, actor, permisos),
    reenviar: (
      id: string,
      categoria: CategoriaDocumento,
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) => ejecutar('REENVIAR', id, categoria, entrada, actor, permisos),
    reasignar: (
      id: string,
      categoria: CategoriaDocumento,
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) => ejecutar('REASIGNAR', id, categoria, entrada, actor, permisos),
    archivar: (
      id: string,
      categoria: CategoriaDocumento,
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) => ejecutar('ARCHIVAR', id, categoria, entrada, actor, permisos),
    anular: (
      id: string,
      categoria: CategoriaDocumento,
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) => ejecutar('ANULAR', id, categoria, entrada, actor, permisos),
  };
}

export type ServicioTramitacion = ReturnType<typeof crearServicioTramitacion>;
export type { ElementoBandeja, FiltroBandeja };
