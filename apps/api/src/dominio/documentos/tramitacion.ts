import type { AccionTramite } from '@sgd/shared';
import { montoAlcanza } from './monto.js';

export type EtapaDeFlujo = { id: string; orden: number; esAdicional: boolean };
export type UmbralDeFlujo = { etapaId: string; montoDesde: string };
export type MovimientoDePasada = { accion: AccionTramite; usuarioId: string };

/**
 * ¿Aplica la etapa al documento? Una etapa adicional solo aplica si el monto alcanza su umbral
 * (`monto >= montoDesde`) y un documento sin monto, que es administrativo, nunca la recorre (BR-38).
 */
export function etapaAplica(
  etapa: EtapaDeFlujo,
  umbrales: readonly UmbralDeFlujo[],
  monto: string | null,
): boolean {
  if (!etapa.esAdicional) return true;
  if (monto === null) return false;
  return umbrales.some((u) => u.etapaId === etapa.id && montoAlcanza(monto, u.montoDesde));
}

/** La primera etapa que aplica con `orden` mayor que `despuesDe` (BR-33, BR-38). */
export function siguienteEtapa<E extends EtapaDeFlujo>(
  etapas: readonly E[],
  umbrales: readonly UmbralDeFlujo[],
  monto: string | null,
  despuesDe = 0,
): E | undefined {
  return [...etapas]
    .sort((a, b) => a.orden - b.orden)
    .find((e) => e.orden > despuesDe && etapaAplica(e, umbrales, monto));
}

/**
 * Quién aprobó la etapa anterior en la pasada en curso (BR-37). Una pasada empieza con el registro
 * y con cada reenvío; las aprobaciones son consecutivas, así que la última de la pasada es la de la
 * etapa anterior. Reenviar no cuenta como aprobación.
 */
export function aprobadorDeLaEtapaAnterior(
  movimientos: readonly MovimientoDePasada[],
): string | null {
  for (let i = movimientos.length - 1; i >= 0; i -= 1) {
    const m = movimientos[i]!;
    if (m.accion === 'REGISTRAR' || m.accion === 'REENVIAR') return null;
    if (m.accion === 'APROBAR') return m.usuarioId;
  }
  return null;
}
