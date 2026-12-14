import type { CategoriaDocumento } from '@sgd/shared';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { Bitacora, UnidadDeTrabajo } from '../bitacora/puertos.js';
import type { ActorDocumento, ServicioDocumentos } from '../documentos/servicio-documentos.js';
import { ErrorNoEncontrado } from '../errores.js';
import type { EventoDeVinculo } from '../expedientes/puertos.js';
import type { ElementoBandeja, FiltroConsulta, RepositorioTramitacion } from './puertos.js';

/** Tope de filas que se leen antes de filtrar por permisos y paginar (docs/05 §1.7). */
export const TOPE_CONSULTA = 1000;

export type DependenciasConsulta = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  tramitacion: RepositorioTramitacion;
  detalleVisible: ServicioDocumentos['detalle'];
  /** Los vínculos y desvínculos del documento con expedientes (BR-95). */
  vinculos: (
    documentoId: string,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ) => Promise<EventoDeVinculo[]>;
};

/** Una celda de CSV: comillas dobles y sin fórmulas que Excel ejecutaría (BR-74). */
function celda(valor: unknown): string {
  if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
  let t =
    valor === null || valor === undefined
      ? ''
      : typeof valor === 'object'
        ? JSON.stringify(valor)
        : String(valor);
  // Sin fórmulas ejecutables: ni al inicio de la celda ni tras un separador `;` o `,`, porque
  // Excel regional parte por `;`. Por eso el texto va siempre entre comillas.
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replaceAll('"', '""')}"`;
}

/** docs/05 §5.2, §5.3 y §5.8: consulta, movimientos, línea de tiempo y exportación. */
export function crearServicioConsulta({
  unidadDeTrabajo,
  bitacora,
  tramitacion,
  detalleVisible,
  vinculos,
}: DependenciasConsulta) {
  async function consultar(
    filtro: FiltroConsulta,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
    accion: 'VER' | 'EXPORTAR' = 'VER',
  ): Promise<ElementoBandeja[]> {
    const filas = await tramitacion.consultar(filtro, TOPE_CONSULTA);
    const visibles: ElementoBandeja[] = [];
    for (const f of filas) {
      const permitido = permisos.permite('SEGUIMIENTO', accion, {
        clase: 'documento',
        categoria: f.categoria,
        tipoDocumentoId: f.tipoDocumentoId,
        esDeLaOficina:
          actor.areaId !== null &&
          (actor.areaId === f.areaActualId || actor.areaId === f.areaOrigenId),
      });
      if (!permitido) continue;
      // Un documento confidencial solo lo ve quien podría abrir su detalle (BR-62).
      if (f.confidencial) {
        try {
          await detalleVisible(f.id, f.categoria, actor, permisos);
        } catch (error) {
          if (error instanceof ErrorNoEncontrado) continue;
          throw error;
        }
      }
      visibles.push(f);
    }
    return visibles;
  }

  return {
    consultar,

    async movimientos(
      id: string,
      categoria: CategoriaDocumento,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) {
      await detalleVisible(id, categoria, actor, permisos);
      return tramitacion.movimientosDelDocumento(id);
    },

    /** Movimientos y ediciones en orden cronológico (BR-39, BR-52, BR-70). */
    async lineaDeTiempo(
      id: string,
      categoria: CategoriaDocumento,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) {
      await detalleVisible(id, categoria, actor, permisos);
      const [movimientos, ediciones, expedientes] = await Promise.all([
        tramitacion.movimientosDelDocumento(id),
        tramitacion.edicionesDelDocumento(id),
        vinculos(id, actor, permisos),
      ]);
      const elementos = [
        ...movimientos.map((m) => ({ clase: 'MOVIMIENTO' as const, ocurridoEn: m.ocurridoEn, m })),
        ...ediciones.map((e) => ({ clase: 'EDICION' as const, ocurridoEn: e.ocurridoEn, e })),
        ...expedientes.map((v) => ({ clase: 'EXPEDIENTE' as const, ocurridoEn: v.ocurridoEn, v })),
      ];
      return elementos.sort((a, b) => a.ocurridoEn.getTime() - b.ocurridoEn.getTime());
    },

    /** CSV con el mismo filtrado que la consulta; deja el evento `documento.exportar` (BR-74). */
    async exportar(
      filtro: FiltroConsulta,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ): Promise<string> {
      // Cada fila debe estar dentro del alcance de EXPORTAR, no solo del de VER (BR-65, BR-74).
      const filas = await consultar(filtro, actor, permisos, 'EXPORTAR');
      const encabezado = [
        'numero',
        'tipo',
        'asunto',
        'proveedorAcreedor',
        'monto',
        'estado',
        'oficinaActual',
        'semaforo',
        'creadoEn',
      ];
      const lineas = filas.map((f) =>
        [
          f.numero,
          f.tipo.nombre,
          f.asunto,
          f.tercero?.razonSocial,
          f.monto,
          f.estado,
          f.areaActual?.codigo,
          f.semaforo,
          f.creadoEn.toISOString(),
        ]
          .map(celda)
          .join(','),
      );
      await unidadDeTrabajo.ejecutar(async (tx) => {
        await bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion: 'documento.exportar',
            entidad: 'documento',
            entidadId: filtro.categoria,
            despues: { categoria: filtro.categoria, filas: filas.length },
          },
          actor.contexto,
        );
      });
      return `\uFEFF${[encabezado.join(','), ...lineas].join('\r\n')}\r\n`;
    },
  };
}
export type ServicioConsulta = ReturnType<typeof crearServicioConsulta>;
