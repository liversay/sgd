import type { EstadoCuenta } from './puertos.js';

const MS_POR_MINUTO = 60_000;

/** BR-64: la cuenta está bloqueada mientras `bloqueadoHasta` sea posterior a `ahora`. */
export function estaBloqueada(estado: EstadoCuenta, ahora: Date): boolean {
  return estado.bloqueadoHasta !== null && estado.bloqueadoHasta.getTime() > ahora.getTime();
}

/** BR-64: registra un fallo de inicio de sesión y bloquea al alcanzar `maxIntentos`. */
export function trasFalloDeInicio(
  estado: EstadoCuenta,
  ahora: Date,
  params: { maxIntentos: number; bloqueoMinutos: number },
): { estado: EstadoCuenta; seBloqueo: boolean } {
  if (estaBloqueada(estado, ahora)) {
    return { estado, seBloqueo: false };
  }

  // Un bloqueo vencido reinicia el conteo (CA-AUT-07, tercer escenario).
  const previos = estado.bloqueadoHasta === null ? estado.intentosFallidos : 0;
  const intentosFallidos = previos + 1;

  if (intentosFallidos >= params.maxIntentos) {
    const bloqueadoHasta = new Date(ahora.getTime() + params.bloqueoMinutos * MS_POR_MINUTO);
    return { estado: { intentosFallidos, bloqueadoHasta }, seBloqueo: true };
  }
  return { estado: { intentosFallidos, bloqueadoHasta: null }, seBloqueo: false };
}

/** BR-64: un inicio de sesión correcto reinicia el contador. */
export function trasInicioCorrecto(): EstadoCuenta {
  return { intentosFallidos: 0, bloqueadoHasta: null };
}
