import { pedir } from './seguridad-api';

export const INDICADORES_SIG = [
  ['resumen', 'Resumen'],
  ['volumen', 'Volumen'],
  ['tiempos', 'Tiempos'],
  ['cumplimiento', 'Cumplimiento de plazos'],
  ['cuellos-botella', 'Cuellos de botella'],
  ['carga-trabajo', 'Carga de trabajo'],
  ['devoluciones-rechazos', 'Devoluciones y rechazos'],
  ['montos-en-tramite', 'Montos en trámite'],
  ['vencimientos', 'Vencimientos'],
  ['anulados', 'Anulados'],
] as const;
export type IndicadorSig = (typeof INDICADORES_SIG)[number][0];

export type FiltroSig = {
  desde?: string;
  hasta?: string;
  categoria?: string;
  claseValor?: string;
  agrupacion?: string;
  areaId?: string;
};

export function parametrosSig(filtro: FiltroSig, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams(extra);
  for (const [k, v] of Object.entries(filtro)) {
    if (!v) continue;
    // Las fechas son días de Panamá (UTC-5).
    p.set(k, k === 'desde' ? `${v}T00:00:00-05:00` : k === 'hasta' ? `${v}T23:59:59.999-05:00` : v);
  }
  return p.toString();
}

export const consultarIndicador = (indicador: IndicadorSig, filtro: FiltroSig) =>
  pedir<unknown>('GET', `/sig/indicadores/${indicador}?${parametrosSig(filtro)}`);
export const rutaExportacionSig = (indicador: IndicadorSig, filtro: FiltroSig) =>
  `/api/v1/sig/indicadores/exportar?${parametrosSig(filtro, { indicador })}`;
export const oficinasSig = () =>
  pedir<{ id: string; codigo: string; nombre: string }[]>('GET', '/sig/oficinas');
