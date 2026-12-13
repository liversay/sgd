import { respuestaErrorSchema } from '@sgd/shared';
import { ErrorApi } from './seguridad-api';

export type EtapaFlujo = {
  id: string;
  orden: number;
  nombre: string;
  areaId: string;
  rolId: string;
  requiereComentario: boolean;
  camposRequeridos: string[];
  esAdicional: boolean;
};
export type UmbralFlujo = {
  id: string;
  montoDesde: string;
  etapaId: string;
  etapaOrden: number | null;
};
export type Flujo = {
  id: string;
  tipoDocumentoId: string;
  version: number;
  vigente: boolean;
  creadoEn: string;
  etapas: EtapaFlujo[];
  umbrales: UmbralFlujo[];
};
export type AdvertenciaFlujo = {
  codigo: string;
  regla: string;
  etapaOrden: number;
  mensaje: string;
};
export type FlujoConAdvertencias = { flujo: Flujo; advertencias: AdvertenciaFlujo[] };

export type EtapaEntrada = {
  orden: number;
  nombre: string;
  areaId: string;
  rolId: string;
  requiereComentario: boolean;
  camposRequeridos: string[];
  esAdicional: boolean;
};
export type FlujoEntrada = {
  etapas: EtapaEntrada[];
  umbrales: { montoDesde: string; etapaOrden: number }[];
};

async function pedirFlujo(metodo: string, ruta: string, cuerpo?: unknown) {
  const respuesta = await fetch(`/api/v1${ruta}`, {
    method: metodo,
    headers: cuerpo === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(10_000),
  });
  const json: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    const error = respuestaErrorSchema.safeParse(json);
    const detalle = error.data?.error.detalles?.[0];
    throw new ErrorApi(
      respuesta.status,
      detalle?.mensaje ?? error.data?.error.mensaje ?? 'No se pudo completar la operación.',
    );
  }
  return json as { datos: Flujo; advertencias?: AdvertenciaFlujo[] };
}

/** La versión vigente y sus advertencias de hoy; `null` si el tipo todavía no tiene flujo. */
export async function flujoVigente(tipoId: string): Promise<FlujoConAdvertencias | null> {
  try {
    const r = await pedirFlujo('GET', `/tipos-documento/${tipoId}/flujos/vigente`);
    return { flujo: r.datos, advertencias: r.advertencias ?? [] };
  } catch (e) {
    if (e instanceof ErrorApi && e.estado === 404) return null;
    throw e;
  }
}

export async function publicarFlujo(
  tipoId: string,
  entrada: FlujoEntrada,
): Promise<FlujoConAdvertencias> {
  const r = await pedirFlujo('POST', `/tipos-documento/${tipoId}/flujos`, entrada);
  return { flujo: r.datos, advertencias: r.advertencias ?? [] };
}
