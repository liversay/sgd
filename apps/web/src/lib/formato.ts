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

/** `100000` o `100000.5` como `100,000.00`: comas para los miles y siempre dos decimales. */
export function formatoMonto(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined || valor === '') return '';
  const n = Number(String(valor).replace(/,/g, ''));
  if (!Number.isFinite(n)) return String(valor);
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Lo que se escribe en un campo de monto: solo dígitos y un punto decimal con hasta dos decimales.
 * Devuelve el valor «crudo» (sin comas), que es el que se valida y se envía.
 */
export function montoEscrito(entrada: string): string {
  const limpio = entrada.replace(/[^\d.]/g, '');
  const [entero = '', ...resto] = limpio.split('.');
  const decimales = resto.join('').slice(0, 2);
  const e = entero.replace(/^0+(?=\d)/, '');
  return resto.length > 0 ? `${e}.${decimales}` : e;
}

/** El valor crudo con comas en los miles, tal como se muestra mientras se escribe. */
export function montoConComas(crudo: string): string {
  const [entero = '', decimales] = crudo.split('.');
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimales === undefined ? miles : `${miles}.${decimales}`;
}
