import { ErrorApi, pedir } from './seguridad-api';

export type FiltroBitacora = {
  accion?: string;
  entidad?: string;
  numeroDocumento?: string;
  ocurridoDesde?: string;
  ocurridoHasta?: string;
};

export type EventoBitacora = {
  id: number;
  ocurridoEn: string;
  usuario: { id: string; nombreCompleto: string } | null;
  accion: string;
  entidad: string;
  entidadId: string | null;
  documento: { id: string; numero: string | null } | null;
  antes?: unknown;
  despues?: unknown;
  ip?: string | null;
  hash?: string;
};

export type PaginaBitacora = { datos: EventoBitacora[]; siguiente: number | null };

export type Sello = {
  id: number;
  generadoEn: string;
  ultimoBitacoraId: number;
  ultimoHash: string;
  notificados: number;
};

export type Verificacion = {
  integra: boolean;
  eventosVerificados: number;
  ultimoEventoId: number | null;
  primerEventoInvalido: { id: number; accion: string; entidad: string } | null;
  sello: { ultimoBitacoraId: number; coincide: boolean } | null;
  duracionMs: number;
  verificadoEn: string;
};

export function parametrosBitacora(filtro: FiltroBitacora, despuesDeId?: number | null): string {
  const p = new URLSearchParams({ orden: 'desc', limite: '50' });
  for (const [k, v] of Object.entries(filtro)) {
    if (!v || !v.trim()) continue;
    // Los campos de fecha se envían como el inicio o el fin del día en Panamá (UTC-5).
    p.set(
      k,
      k === 'ocurridoDesde'
        ? `${v}T00:00:00-05:00`
        : k === 'ocurridoHasta'
          ? `${v}T23:59:59.999-05:00`
          : v.trim(),
    );
  }
  if (despuesDeId) p.set('despuesDeId', String(despuesDeId));
  return p.toString();
}

export async function consultarBitacora(
  filtro: FiltroBitacora,
  despuesDeId?: number | null,
): Promise<PaginaBitacora> {
  const r = await fetch(`/api/v1/auditoria/bitacora?${parametrosBitacora(filtro, despuesDeId)}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) {
    const e = (await r.json().catch(() => null)) as { error?: { mensaje?: string } } | null;
    throw new ErrorApi(r.status, e?.error?.mensaje ?? 'No se pudo consultar la bitácora.');
  }
  return (await r.json()) as PaginaBitacora;
}

export const rutaExportacionBitacora = (filtro: FiltroBitacora) =>
  `/api/v1/auditoria/bitacora/exportar?${parametrosBitacora(filtro)}`;
export const eventoDeBitacora = (id: number) =>
  pedir<EventoBitacora>('GET', `/auditoria/bitacora/${id}`);
/** Estado de un proceso automático desde que arrancó la API (docs/13 fase 4). */
export type Proceso = {
  nombre: 'plazos' | 'sello';
  situacion: 'OK' | 'SIN_EJECUTAR' | 'FALLANDO' | 'ATRASADO';
  intervaloMinutos: number;
  ultimoInicio: string | null;
  ultimoExito: string | null;
  ultimoFallo: string | null;
  ultimoError: string | null;
  ultimaDuracionMs: number | null;
  ejecuciones: number;
  fallos: number;
};
export const listarProcesos = () => pedir<Proceso[]>('GET', '/auditoria/procesos');
export const listarSellos = () => pedir<Sello[]>('GET', '/auditoria/sellos');
export const rutaDescargaSello = (id: number) => `/api/v1/auditoria/sellos/${id}/descarga`;
export const verificarBitacora = (sello?: unknown) =>
  pedir<Verificacion>('POST', '/auditoria/bitacora/verificaciones', sello ? { sello } : {});
