/** Monto en balboas: cadena decimal, mayor que 0, con 2 decimales como máximo (BR-16). */
export type ResultadoMonto = { ok: true; valor: string } | { ok: false; mensaje: string };

const DECIMAL = /^-?\d+(\.\d+)?$/;
/** `numeric(18, 2)`: 16 dígitos enteros. */
const MAX_ENTEROS = 16;

export function validarMonto(entrada: unknown): ResultadoMonto {
  const texto =
    typeof entrada === 'number' && Number.isFinite(entrada)
      ? String(entrada)
      : typeof entrada === 'string'
        ? entrada.trim()
        : '';
  if (!DECIMAL.test(texto)) return { ok: false, mensaje: 'El monto debe ser un número decimal.' };
  const [enteros = '', decimales = ''] = texto.replace('-', '').split('.');
  if (texto.startsWith('-') || /^0*(\.0*)?$/.test(texto.replace('-', ''))) {
    return { ok: false, mensaje: 'El monto debe ser mayor que 0' };
  }
  if (decimales.length > 2) {
    return { ok: false, mensaje: 'El monto admite como máximo 2 decimales' };
  }
  if (enteros.replace(/^0+/, '').length > MAX_ENTEROS) {
    return { ok: false, mensaje: 'El monto es demasiado grande.' };
  }
  return { ok: true, valor: `${enteros.replace(/^0+(?=\d)/, '')}.${decimales.padEnd(2, '0')}` };
}

const centavos = (v: string): bigint => {
  const [e = '0', d = ''] = v.split('.');
  return BigInt(e) * 100n + BigInt(d.padEnd(2, '0').slice(0, 2));
};

/** `monto >= montoDesde`, sin pasar por coma flotante (BR-38). */
export const montoAlcanza = (monto: string, montoDesde: string): boolean =>
  centavos(monto) >= centavos(montoDesde);
