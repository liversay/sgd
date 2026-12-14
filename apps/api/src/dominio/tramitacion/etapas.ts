import { montoAlcanza } from '../documentos/monto.js';

export type EtapaDeFlujo = { id: string; orden: number; esAdicional: boolean };
export type UmbralDeFlujo = { etapaId: string; montoDesde: string };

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
