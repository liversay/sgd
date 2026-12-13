import type { CategoriaDocumento } from '@sgd/shared';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import { etapaAplica } from '../../dominio/documentos/tramitacion.js';
import { calcularSemaforo, diasHabilesCompletos } from '../../dominio/documentos/plazo.js';
import type { Reloj } from '../autenticacion/puertos.js';
import type { ActorDocumento, ServicioDocumentos } from '../documentos/servicio-documentos.js';
import type { RepositorioTramitacion } from './puertos.js';

export type EstadoDeEtapa = 'completada' | 'actual' | 'pendiente' | 'saltada';

export type DependenciasSeguimiento = {
  documentos: Pick<ServicioDocumentos, 'detalle'>;
  tramitacion: RepositorioTramitacion;
  reloj: Reloj;
  feriadosActivos: () => Promise<Set<string>>;
  plazoOficinaDias: () => Promise<number>;
  porcentajeAviso: () => Promise<number>;
};

/** docs/05 §5.8: dónde está el documento, quién responde y cuánto lleva en la oficina. */
export function crearServicioSeguimiento(deps: DependenciasSeguimiento) {
  const { documentos, tramitacion, reloj } = deps;

  async function seguimiento(
    id: string,
    categoria: CategoriaDocumento,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ) {
    // Si no existe o no se puede ver, `404` (BR-62, BR-65).
    const doc = await documentos.detalle(id, categoria, actor, permisos);
    const [feriados, plazoDias, porcentaje, flujo, movimientos] = await Promise.all([
      deps.feriadosActivos(),
      deps.plazoOficinaDias(),
      deps.porcentajeAviso(),
      doc.flujoId ? tramitacion.flujoPorId(doc.flujoId) : Promise.resolve(null),
      tramitacion.movimientosDelDocumento(id),
    ]);
    const etapaActual = doc.etapaActual;
    const enCurso = doc.estado === 'EN_TRAMITE' || doc.estado === 'DEVUELTO';
    const ahora = reloj.ahora();

    // Quienes responden: el asignado o, sin asignación, los usuarios con el rol de la etapa.
    // Con el documento devuelto a la oficina de origen no hay etapa: responde el registrador.
    const responsables = doc.responsable
      ? [doc.responsable]
      : etapaActual && enCurso
        ? await tramitacion.responsablesDeEtapa(etapaActual.areaId, etapaActual.rolId)
        : [];

    const tiempo =
      enCurso && doc.oficinaIngresoEn && doc.oficinaVenceEn
        ? (() => {
            const completos = diasHabilesCompletos(doc.oficinaIngresoEn, ahora, feriados);
            return {
              diasHabiles: completos,
              plazoDias,
              porcentaje: Math.min(100, Math.floor((completos * 100) / plazoDias)),
              // El valor exacto al momento de consultar; el guardado lo mueve el job (docs/07 §8.4).
              semaforo: calcularSemaforo({
                ingreso: doc.oficinaIngresoEn,
                vence: doc.oficinaVenceEn,
                ahora,
                plazoDias,
                porcentaje,
                feriados,
              }),
            };
          })()
        : null;

    // La pasada actual empieza con el último registro o reenvío (BR-37).
    const inicios = movimientos.filter((m) => m.accion === 'REGISTRAR' || m.accion === 'REENVIAR');
    const desde = movimientos.findLastIndex(
      (m) => m.accion === 'REGISTRAR' || m.accion === 'REENVIAR',
    );
    const aprobadas = new Set(
      movimientos
        .slice(desde < 0 ? 0 : desde)
        .filter((m) => m.accion === 'APROBAR' && m.etapa)
        .map((m) => m.etapa!.orden),
    );
    const recorrido = (flujo?.etapas ?? []).map((e) => {
      const estado: EstadoDeEtapa =
        e.id === doc.etapaActualId
          ? 'actual'
          : e.esAdicional && !etapaAplica(e, flujo!.umbrales, doc.monto)
            ? 'saltada'
            : aprobadas.has(e.orden)
              ? 'completada'
              : 'pendiente';
      return { orden: e.orden, nombre: e.nombre, areaId: e.areaId, rolId: e.rolId, estado };
    });

    return {
      documento: doc,
      pasada: Math.max(1, inicios.length),
      responsables,
      conElRegistrador: doc.estado === 'DEVUELTO' && doc.etapaActualId === null,
      tiempo,
      recorrido,
    };
  }

  return { seguimiento };
}
export type ServicioSeguimiento = ReturnType<typeof crearServicioSeguimiento>;
