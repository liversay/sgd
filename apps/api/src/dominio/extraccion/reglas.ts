import {
  CAMPOS_BASE_EXTRAIBLES as CAMPOS_BASE_EXTRAIBLES_COMPARTIDOS,
  type CategoriaDocumento,
  type TipoDatoCampo,
} from '@sgd/shared';

/** Campos base que admiten regla de extracción por categoría (BR-13, BR-14, BR-25). */
export const CAMPOS_BASE_EXTRAIBLES: Record<CategoriaDocumento, readonly string[]> =
  CAMPOS_BASE_EXTRAIBLES_COMPARTIDOS;

/** Nombre del campo base en el JSON (camelCase, docs/05 §1). */
export const NOMBRE_JSON_BASE: Record<string, string> = {
  remitente: 'remitente',
  destinatario: 'destinatario',
  asunto: 'asunto',
  descripcion: 'descripcion',
  monto: 'monto',
  tercero_id: 'terceroId',
  fecha_vencimiento: 'fechaVencimiento',
};

export const MAX_PATRON = 500;
/** Texto máximo sobre el que se aplica una regla; acota el costo de un patrón malo. */
export const MAX_TEXTO = 50_000;
const MAX_VALOR = 1_000;

/** Tipo de dato con que se normaliza cada campo base. */
export const TIPO_DATO_BASE: Record<string, TipoDatoCampo> = {
  remitente: 'texto',
  destinatario: 'texto',
  asunto: 'texto',
  descripcion: 'texto_largo',
  monto: 'decimal',
  tercero_id: 'texto',
  fecha_vencimiento: 'fecha',
};

export type ReglaDeExtraccion = {
  campo: string;
  metodo: 'ETIQUETA' | 'PATRON';
  etiqueta: string | null;
  patron: string | null;
};

/**
 * Un cuantificador sobre un grupo que ya contiene otro (`(a+)+`, `(.*)*`, `(a|b*)+`) es la forma
 * típica de backtracking catastrófico (ReDoS). Es una revisión conservadora, no una prueba.
 */
function tieneCuantificadorAnidado(patron: string): boolean {
  const pila: boolean[] = []; // por cada grupo abierto: ¿contiene un cuantificador?
  let escapado = false;
  let enClase = false;
  for (let i = 0; i < patron.length; i++) {
    const c = patron[i]!;
    if (escapado) {
      escapado = false;
      continue;
    }
    if (c === '\\') escapado = true;
    else if (enClase) enClase = c !== ']';
    else if (c === '[') enClase = true;
    else if (c === '(') pila.push(false);
    else if (c === ')') {
      const contiene = pila.pop() ?? false;
      const siguiente = patron[i + 1];
      const cuantificado =
        siguiente === '*' || siguiente === '+' || /^\{\d*,\d*\}/.test(patron.slice(i + 1));
      if (contiene && cuantificado) return true;
      if (contiene && pila.length) pila[pila.length - 1] = true;
    } else if (c === '*' || c === '+' || (c === '{' && /^\{\d*,\d*\}/.test(patron.slice(i)))) {
      if (pila.length) pila[pila.length - 1] = true;
    }
  }
  return false;
}

/** Expresión con exactamente un grupo de captura y de hasta 500 caracteres (docs/05 §6.9). */
export function validarPatron(patron: string): string | null {
  if (!patron || patron.length > MAX_PATRON)
    return `El patrón es obligatorio y tiene hasta ${MAX_PATRON} caracteres.`;
  let re: RegExp;
  try {
    re = new RegExp(patron);
  } catch {
    return 'El patrón no es una expresión regular válida.';
  }
  if (tieneCuantificadorAnidado(patron))
    return 'El patrón tiene cuantificadores anidados, como (a+)+, que pueden colgar el servidor.';
  // `|` vacío siempre coincide: la cantidad de grupos es la longitud del resultado menos uno.
  const grupos = (new RegExp(`${re.source}|`).exec('')?.length ?? 1) - 1;
  return grupos === 1 ? null : 'El patrón debe tener un grupo de captura.';
}

/**
 * Busca el valor de un campo en el texto del PDF: lo que sigue a la etiqueta hasta el fin de la
 * línea, o el grupo de captura del patrón. `null` si no aparece o queda vacío (BR-25).
 */
export function aplicarRegla(texto: string, regla: ReglaDeExtraccion): string | null {
  const t = texto.slice(0, MAX_TEXTO);
  let crudo: string | undefined;
  if (regla.metodo === 'ETIQUETA') {
    if (!regla.etiqueta) return null;
    const i = t.toLowerCase().indexOf(regla.etiqueta.toLowerCase());
    if (i < 0) return null;
    crudo = t.slice(i + regla.etiqueta.length).split(/\r?\n/, 1)[0];
  } else {
    if (!regla.patron) return null;
    try {
      crudo = new RegExp(regla.patron, 'm').exec(t)?.[1];
    } catch {
      return null;
    }
  }
  const valor = crudo?.slice(0, MAX_VALOR).replace(/\s+/g, ' ').trim();
  return valor ? valor : null;
}

export type Opcion = { valor: string; etiqueta: string };
export type Validacion = {
  min?: number;
  max?: number;
  longitudMax?: number;
  regex?: string;
} | null;
export type ResultadoNormalizacion =
  { ok: true; valor: string | number | boolean | string[] } | { ok: false };

/** Normaliza el texto capturado según el tipo de dato y lo valida (docs/05 §5.5). */
export function normalizarValor(
  crudo: string,
  tipoDato: TipoDatoCampo,
  opciones: readonly Opcion[] | null = null,
  validacion: Validacion = null,
  esMonto = false,
): ResultadoNormalizacion {
  const NO = { ok: false } as const;
  const enRango = (n: number) =>
    !(validacion?.min !== undefined && n < validacion.min) &&
    !(validacion?.max !== undefined && n > validacion.max);
  switch (tipoDato) {
    case 'texto':
    case 'texto_largo': {
      if (validacion?.longitudMax !== undefined && crudo.length > validacion.longitudMax) return NO;
      if (validacion?.regex !== undefined && !new RegExp(validacion.regex).test(crudo)) return NO;
      return { ok: true, valor: crudo };
    }
    case 'numero': {
      const n = Number(crudo.replace(/,/g, ''));
      return Number.isInteger(n) && enRango(n) ? { ok: true, valor: n } : NO;
    }
    case 'decimal': {
      const limpio = crudo.replace(/^B\/\.\s*/i, '').replace(/,/g, '');
      if (!/^\d+(\.\d+)?$/.test(limpio)) return NO;
      const n = Number(limpio);
      if (esMonto) {
        // BR-16: mayor que 0 y como máximo 2 decimales; se propone con 2 decimales.
        if (!(n > 0) || (limpio.split('.')[1]?.length ?? 0) > 2) return NO;
        return enRango(n) ? { ok: true, valor: n.toFixed(2) } : NO;
      }
      return enRango(n) ? { ok: true, valor: n } : NO;
    }
    case 'fecha': {
      const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(crudo);
      const iso = dmy
        ? `${dmy[3]}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`
        : /^\d{4}-\d{2}-\d{2}$/.test(crudo)
          ? crudo
          : null;
      const d = iso ? new Date(`${iso}T00:00:00Z`) : null;
      return iso && d && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso)
        ? { ok: true, valor: iso }
        : NO;
    }
    case 'booleano': {
      const v = crudo.toLowerCase();
      if (['sí', 'si', 'true', 'verdadero'].includes(v)) return { ok: true, valor: true };
      if (['no', 'false', 'falso'].includes(v)) return { ok: true, valor: false };
      return NO;
    }
    case 'lista':
    case 'lista_multiple': {
      const buscar = (t: string) =>
        opciones?.find(
          (o) =>
            o.valor.toLowerCase() === t.toLowerCase() ||
            o.etiqueta.toLowerCase() === t.toLowerCase(),
        )?.valor;
      if (tipoDato === 'lista') {
        const v = buscar(crudo);
        return v === undefined ? NO : { ok: true, valor: v };
      }
      const partes = crudo
        .split(/[,;]/)
        .map((p) => p.trim())
        .filter(Boolean);
      const valores = partes.map(buscar);
      return partes.length && valores.every((v) => v !== undefined)
        ? { ok: true, valor: valores as string[] }
        : NO;
    }
  }
}
