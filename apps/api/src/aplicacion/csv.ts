/** Marca de orden de bytes UTF-8 para que Excel abra el CSV con los acentos bien. */
export const BOM = String.fromCharCode(0xfeff);

/**
 * Una celda de CSV: el texto va siempre entre comillas y sin fórmulas ejecutables, ni al inicio de
 * la celda ni tras un separador `;` o `,` (BR-74).
 */
export function celdaCsv(valor: unknown): string {
  if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
  let t = valor === null || valor === undefined ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replaceAll('"', '""')}"`;
}
