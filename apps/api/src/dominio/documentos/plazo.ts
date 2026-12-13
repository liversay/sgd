/** Zona horaria fija del MVP (BR-90): Panamá es UTC-5 todo el año, sin horario de verano. */
const DESFASE_PANAMA_MS = -5 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

/** Fecha local de Panamá en `AAAA-MM-DD`. */
function fechaEnPanama(instante: Date): string {
  return new Date(instante.getTime() + DESFASE_PANAMA_MS).toISOString().slice(0, 10);
}

/** Año del registro con la hora de Panamá (BR-02, BR-90). */
export function anioEnPanama(instante: Date): number {
  return Number(fechaEnPanama(instante).slice(0, 4));
}

/** `SGD-AAAA-NNNNNN` (BR-01). */
export function formatearNumero(anio: number, correlativo: number): string {
  return `SGD-${anio}-${String(correlativo).padStart(6, '0')}`;
}

/**
 * Fin del día hábil `plazoDias` posterior al día de entrada, en hora de Panamá (BR-45): el día de
 * entrada no cuenta y no cuentan los sábados, los domingos ni los feriados activos (`AAAA-MM-DD`).
 * Devuelve el instante en UTC.
 */
export function calcularVencimiento(
  entrada: Date,
  plazoDias: number,
  feriados: ReadonlySet<string>,
): Date {
  // Se trabaja con el día local como si fuera UTC a medianoche.
  let dia = Date.parse(`${fechaEnPanama(entrada)}T00:00:00Z`);
  let contados = 0;
  while (contados < plazoDias) {
    dia += DIA_MS;
    const fecha = new Date(dia);
    const semana = fecha.getUTCDay();
    if (semana === 0 || semana === 6 || feriados.has(fecha.toISOString().slice(0, 10))) continue;
    contados++;
  }
  // Fin del día local: 23:59:59.999 de Panamá.
  return new Date(dia + DIA_MS - 1 - DESFASE_PANAMA_MS);
}
