import type { EstadoDocumento } from '@sgd/shared';

/** Las acciones de trámite que cambian el estado de un documento (docs/07 §3). */
export type AccionDeTramite =
  'APROBAR' | 'RECHAZAR' | 'DEVOLVER' | 'REENVIAR' | 'REASIGNAR' | 'ARCHIVAR' | 'ANULAR';

/** Máquina de estados (docs/07 §3, BR-40): desde qué estados se puede hacer cada acción. */
export const ESTADO_ORIGEN: Readonly<Record<AccionDeTramite, readonly EstadoDocumento[]>> = {
  APROBAR: ['EN_TRAMITE'],
  RECHAZAR: ['EN_TRAMITE'],
  DEVOLVER: ['EN_TRAMITE'],
  REENVIAR: ['DEVUELTO'],
  REASIGNAR: ['EN_TRAMITE', 'DEVUELTO'],
  ARCHIVAR: ['FINALIZADO'],
  ANULAR: ['EN_TRAMITE', 'DEVUELTO'],
};

/** Un documento en estado terminal ya no vuelve a tramitarse (FINALIZADO solo se archiva). */
export const esTerminal = (estado: EstadoDocumento): boolean =>
  estado === 'FINALIZADO' ||
  estado === 'RECHAZADO' ||
  estado === 'ARCHIVADO' ||
  estado === 'ANULADO';

/** `null` si la acción se puede hacer en `estado`; si no, el mensaje de BR-40 para el usuario. */
export function transicionInvalida(
  accion: AccionDeTramite,
  estado: EstadoDocumento,
): string | null {
  if (ESTADO_ORIGEN[accion].includes(estado)) return null;
  if (accion === 'ANULAR' && estado === 'FINALIZADO') {
    return 'Un documento finalizado no se puede anular';
  }
  if (esTerminal(estado) && estado !== 'FINALIZADO') {
    return `El documento está ${estado} y es un estado terminal.`;
  }
  return `La acción no se puede hacer con el documento en estado ${estado}.`;
}
