/** Textos y formatos comunes de las pantallas: fechas en hora de Panamá, estados y semáforo. */
export const fecha = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString('es-PA', {
        timeZone: 'America/Panama',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—';

export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString('es-PA', {
    timeZone: 'America/Panama',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

type Variante = 'default' | 'secondary' | 'success' | 'warning' | 'destructive';

export const ESTADO: Record<string, { texto: string; variante: Variante }> = {
  EN_TRAMITE: { texto: 'En trámite', variante: 'default' },
  DEVUELTO: { texto: 'Devuelto', variante: 'warning' },
  FINALIZADO: { texto: 'Finalizado', variante: 'success' },
  RECHAZADO: { texto: 'Rechazado', variante: 'destructive' },
  ARCHIVADO: { texto: 'Archivado', variante: 'secondary' },
  ANULADO: { texto: 'Anulado', variante: 'destructive' },
};

export const estadoDe = (codigo: string) =>
  ESTADO[codigo] ?? { texto: codigo, variante: 'secondary' as const };

export const SEMAFORO: Record<string, { texto: string; variante: Variante }> = {
  EN_TIEMPO: { texto: 'En tiempo', variante: 'success' },
  POR_VENCER: { texto: 'Por vencer', variante: 'warning' },
  VENCIDO: { texto: 'Vencido', variante: 'destructive' },
};

export const irAInicio = () => {
  window.location.hash = '#/inicio';
};
