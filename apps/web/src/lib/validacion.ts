import type { Errores } from '@/components/ui/resumen-errores';

/** Reglas de validación de formularios: cada una devuelve el mensaje de error o `undefined`. */
export type Regla = (valor: string) => string | undefined;

export const requerido =
  (mensaje: string): Regla =>
  (v) =>
    v.trim() === '' ? mensaje : undefined;

export const maximo =
  (n: number, mensaje: string): Regla =>
  (v) =>
    v.trim().length > n ? mensaje : undefined;

export const minimo =
  (n: number, mensaje: string): Regla =>
  (v) =>
    v.length < n ? mensaje : undefined;

/** Como `minimo`, pero sin contar los espacios del principio y del final. */
export const minimoTexto =
  (n: number, mensaje: string): Regla =>
  (v) =>
    v.trim().length < n ? mensaje : undefined;

export const correo =
  (mensaje: string): Regla =>
  (v) =>
    v.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? undefined : mensaje;

export const fechaIso =
  (mensaje: string): Regla =>
  (v) => {
    if (v.trim() === '') return undefined;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return mensaje;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.getUTCMonth() === Number(m[2]) - 1 ? undefined : mensaje;
  };

export const monto =
  (mensaje: string): Regla =>
  (v) =>
    v.trim() === '' || /^\d+(\.\d{1,2})?$/.test(v.trim()) ? undefined : mensaje;

export const entero =
  (mensaje: string, min = 0, max = Number.MAX_SAFE_INTEGER): Regla =>
  (v) => {
    if (v.trim() === '') return undefined;
    const n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max ? undefined : mensaje;
  };

export const patron =
  (re: RegExp, mensaje: string): Regla =>
  (v) =>
    v.trim() === '' || re.test(v.trim()) ? undefined : mensaje;

/** Aplica las reglas de cada campo; el primer error de un campo es el que se muestra. */
export function validar(valores: Record<string, string>, reglas: Record<string, Regla[]>): Errores {
  const errores: Errores = {};
  for (const [id, lista] of Object.entries(reglas)) {
    for (const regla of lista) {
      const mensaje = regla(valores[id] ?? '');
      if (mensaje) {
        errores[id] = mensaje;
        break;
      }
    }
  }
  return errores;
}

/** Los valores de un `<form>` como texto, por el `name` de cada campo. */
export function valoresDe(formulario: HTMLFormElement): Record<string, string> {
  const salida: Record<string, string> = {};
  for (const [k, v] of new FormData(formulario)) if (typeof v === 'string') salida[k] = v;
  return salida;
}
