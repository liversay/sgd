/** Zona horaria fija del MVP (BR-90): Panamá es UTC-5 todo el año, sin horario de verano. */
const DESFASE_PANAMA_MS = -5 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

/** Fecha local de Panamá en `AAAA-MM-DD`. */
export function fechaEnPanama(instante: Date): string {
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

/**
 * Días hábiles **completos** que lleva el documento en la oficina (BR-45): los posteriores al día de
 * entrada y anteriores al día en curso, sin fines de semana ni feriados activos. El día en curso
 * todavía no cuenta.
 */
export function diasHabilesCompletos(
  ingreso: Date,
  ahora: Date,
  feriados: ReadonlySet<string>,
): number {
  const hoy = Date.parse(`${fechaEnPanama(ahora)}T00:00:00Z`);
  let dia = Date.parse(`${fechaEnPanama(ingreso)}T00:00:00Z`);
  let completos = 0;
  while (dia + DIA_MS < hoy) {
    dia += DIA_MS;
    const fecha = new Date(dia);
    const semana = fecha.getUTCDay();
    if (semana === 0 || semana === 6 || feriados.has(fecha.toISOString().slice(0, 10))) continue;
    completos++;
  }
  return completos;
}

/** Umbral del aviso: `floor(plazo × porcentaje / 100)` días hábiles completos (BR-47, BR-90). */
export function umbralDeAviso(plazoDias: number, porcentaje: number): number {
  return Math.floor((plazoDias * porcentaje) / 100);
}

export type SemaforoCalculado = 'EN_TIEMPO' | 'POR_VENCER' | 'VENCIDO';

/**
 * Semáforo del documento en su oficina (BR-47): vencido después de `vence`; por vencer al
 * completar el umbral de días hábiles; en tiempo antes.
 */
export function calcularSemaforo(datos: {
  ingreso: Date;
  vence: Date;
  ahora: Date;
  plazoDias: number;
  porcentaje: number;
  feriados: ReadonlySet<string>;
}): SemaforoCalculado {
  if (datos.ahora.getTime() > datos.vence.getTime()) return 'VENCIDO';
  const completos = diasHabilesCompletos(datos.ingreso, datos.ahora, datos.feriados);
  return completos >= umbralDeAviso(datos.plazoDias, datos.porcentaje) ? 'POR_VENCER' : 'EN_TIEMPO';
}
