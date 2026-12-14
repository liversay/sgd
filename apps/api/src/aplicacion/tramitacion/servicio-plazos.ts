import type { Semaforo } from '@sgd/shared';
import { calcularSemaforo, calcularVencimiento } from '../../dominio/documentos/plazo.js';
import type { Reloj } from '../autenticacion/puertos.js';
import type { Bitacora, Transaccion, UnidadDeTrabajo } from '../bitacora/puertos.js';
import type { DocumentoEnCurso, NotificacionNueva, RepositorioTramitacion } from './puertos.js';

export type MotivoDeRecalculo = 'periodico' | 'feriado' | 'parametro';

export type ResultadoDelJob = {
  /** `false` si otra ejecución tenía el candado. */
  ejecutado: boolean;
  revisados: number;
  vencimientosRecalculados: number;
  semaforosCambiados: number;
  notificaciones: number;
};

export type DependenciasPlazos = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  tramitacion: RepositorioTramitacion;
  reloj: Reloj;
  nuevoId: () => string;
  /** Feriados activos, `AAAA-MM-DD` (BR-46). */
  feriadosActivos: () => Promise<Set<string>>;
  /** Parámetro `plazo_oficina_dias` (BR-90). */
  plazoOficinaDias: () => Promise<number>;
  /** Parámetro `semaforo_porcentaje_aviso` (BR-90). */
  porcentajeAviso: () => Promise<number>;
};

const SISTEMA = { ip: null, userAgent: null, requestId: null } as const;

const ACCION_DE_RESUMEN: Record<Exclude<MotivoDeRecalculo, 'periodico'>, string> = {
  feriado: 'feriado.recalcular_vencimientos',
  parametro: 'parametro.recalcular_vencimientos',
};

/**
 * El job de plazos (docs/07 §8.4): recalcula el vencimiento y el semáforo de los documentos en
 * curso y avisa solo cuando algo cambia, de modo que repetirlo no duplica avisos (BR-47, BR-48).
 */
export function crearServicioPlazos(deps: DependenciasPlazos) {
  const { unidadDeTrabajo, bitacora, tramitacion, reloj, nuevoId } = deps;

  /** El responsable del documento (BR-48): el asignado o quienes atienden su etapa. */
  async function responsables(tx: Transaccion, d: DocumentoEnCurso): Promise<string[]> {
    if (d.responsableUsuarioId) return [d.responsableUsuarioId];
    if (d.etapaId && d.areaActualId && d.rolId)
      return tramitacion.usuariosConRolTx(tx, d.areaActualId, d.rolId);
    // Devuelto a la oficina de origen: quienes pueden corregirlo.
    return tramitacion.usuariosConPermisoTx(tx, d.areaOrigenId, 'REGISTRO', 'EDITAR');
  }

  async function destinatarios(
    tx: Transaccion,
    d: DocumentoEnCurso,
    nuevo: Semaforo,
  ): Promise<string[]> {
    const ids = new Set(await responsables(tx, d));
    if (nuevo === 'VENCIDO') {
      const area = d.areaActualId ?? d.areaOrigenId;
      const jefe = await tramitacion.jefeDeOficinaTx(tx, area);
      if (jefe) ids.add(jefe);
    }
    return [...ids];
  }

  async function ejecutar(motivo: MotivoDeRecalculo = 'periodico'): Promise<ResultadoDelJob> {
    const [feriados, plazoDias, porcentaje] = await Promise.all([
      deps.feriadosActivos(),
      deps.plazoOficinaDias(),
      deps.porcentajeAviso(),
    ]);
    return unidadDeTrabajo.ejecutar(async (tx) => {
      const vacio: ResultadoDelJob = {
        ejecutado: false,
        revisados: 0,
        vencimientosRecalculados: 0,
        semaforosCambiados: 0,
        notificaciones: 0,
      };
      if (!(await tramitacion.tomarCandadoDelJobTx(tx))) return vacio;

      const ahora = reloj.ahora();
      const documentos = await tramitacion.documentosEnCursoTx(tx);
      const avisos: NotificacionNueva[] = [];
      let vencimientos = 0;
      let semaforos = 0;

      for (const d of documentos) {
        const vence = calcularVencimiento(d.oficinaIngresoEn, plazoDias, feriados);
        const semaforo = calcularSemaforo({
          ingreso: d.oficinaIngresoEn,
          vence,
          ahora,
          plazoDias,
          porcentaje,
          feriados,
        });
        const cambiaVence = vence.getTime() !== d.oficinaVenceEn.getTime();
        const anterior: Semaforo = d.semaforo ?? 'EN_TIEMPO';
        const cambiaSemaforo = semaforo !== anterior;
        if (!cambiaVence && !cambiaSemaforo) continue;

        await tramitacion.actualizarPlazoTx(tx, d.id, { oficinaVenceEn: vence, semaforo });
        if (cambiaVence) {
          vencimientos++;
          await bitacora.registrar(
            tx,
            {
              usuarioId: null,
              accion: 'documento.recalcular_vencimiento',
              entidad: 'documento',
              entidadId: d.id,
              documentoId: d.id,
              antes: { oficinaVenceEn: d.oficinaVenceEn.toISOString() },
              despues: { oficinaVenceEn: vence.toISOString() },
            },
            SISTEMA,
          );
        }
        if (cambiaSemaforo) {
          semaforos++;
          await bitacora.registrar(
            tx,
            {
              usuarioId: null,
              accion: 'documento.semaforo',
              entidad: 'documento',
              entidadId: d.id,
              documentoId: d.id,
              antes: { semaforo: anterior },
              despues: { semaforo },
            },
            SISTEMA,
          );
          if (semaforo !== 'EN_TIEMPO') {
            for (const usuarioId of await destinatarios(tx, d, semaforo))
              avisos.push({
                id: nuevoId(),
                usuarioId,
                documentoId: d.id,
                tipo: semaforo === 'VENCIDO' ? 'VENCIDO' : 'POR_VENCER',
                creadaEn: ahora,
              });
          }
        }
      }

      // Aviso de configuración (BR-43): una etapa vigente que nadie puede atender.
      const problemas = await tramitacion.etapasConProblemaTx(tx);
      if (problemas.length > 0) {
        const admins = await tramitacion.usuariosConPermisoGlobalTx(
          tx,
          'ADMINISTRACION',
          'CONFIGURAR',
        );
        for (const p of problemas)
          for (const usuarioId of admins)
            avisos.push({
              id: nuevoId(),
              usuarioId,
              documentoId: null,
              etapaId: p.etapaId,
              tipo: 'CONFIG_FLUJO',
              creadaEn: ahora,
            });
      }
      await tramitacion.notificarTx(tx, avisos);

      if (motivo !== 'periodico') {
        await bitacora.registrar(
          tx,
          {
            usuarioId: null,
            accion: ACCION_DE_RESUMEN[motivo],
            entidad: 'documento',
            entidadId: 'todos',
            despues: { documentos: vencimientos },
          },
          SISTEMA,
        );
      }
      return {
        ejecutado: true,
        revisados: documentos.length,
        vencimientosRecalculados: vencimientos,
        semaforosCambiados: semaforos,
        notificaciones: avisos.length,
      };
    });
  }

  return { ejecutar };
}
export type ServicioPlazos = ReturnType<typeof crearServicioPlazos>;
