import type { DetalleError } from '../../aplicacion/errores.js';
import type { CampoFila } from '../../aplicacion/tipos/puertos.js';

export type ResultadoDatosExtra =
  { ok: true; datos: Record<string, unknown> } | { ok: false; detalles: DetalleError[] };

const ESFECHA = /^\d{4}-\d{2}-\d{2}$/;

/** `null` si el valor es válido para el campo; si no, el mensaje (BR-19). */
function errorDeValor(campo: CampoFila, valor: unknown): string | null {
  const v = campo.validacion;
  const fueraDeRango = (n: number) =>
    (v?.min !== undefined && n < v.min) || (v?.max !== undefined && n > v.max);
  const opcion = (x: unknown) => campo.opciones?.some((o) => o.valor === x) ?? false;
  switch (campo.tipoDato) {
    case 'texto':
    case 'texto_largo':
      if (typeof valor !== 'string') return 'Debe ser un texto.';
      if (v?.longitudMax !== undefined && valor.length > v.longitudMax)
        return `Debe tener hasta ${v.longitudMax} caracteres.`;
      if (v?.regex !== undefined && !new RegExp(v.regex).test(valor))
        return 'No cumple el formato esperado.';
      return null;
    case 'numero':
      if (typeof valor !== 'number' || !Number.isInteger(valor))
        return 'Debe ser un número entero.';
      return fueraDeRango(valor) ? 'Está fuera del rango permitido.' : null;
    case 'decimal':
      if (typeof valor !== 'number' || !Number.isFinite(valor)) return 'Debe ser un número.';
      return fueraDeRango(valor) ? 'Está fuera del rango permitido.' : null;
    case 'fecha': {
      if (typeof valor !== 'string' || !ESFECHA.test(valor))
        return 'Debe ser una fecha AAAA-MM-DD.';
      const d = new Date(`${valor}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(valor)
        ? null
        : 'Debe ser una fecha AAAA-MM-DD.';
    }
    case 'booleano':
      return typeof valor === 'boolean' ? null : 'Debe ser verdadero o falso.';
    case 'lista':
      return opcion(valor) ? null : 'Debe ser una de las opciones del campo.';
    case 'lista_multiple':
      return Array.isArray(valor) && valor.length > 0 && valor.every(opcion)
        ? null
        : 'Debe ser una lista de opciones del campo.';
  }
}

/**
 * Valida `datosExtra` contra los campos adicionales **activos y vigentes ahora** (BR-18, BR-22).
 * `previos` son los valores ya guardados: los de campos desactivados se conservan sin tocarlos
 * (BR-21) y no se pueden modificar.
 */
export function validarDatosExtra(
  campos: readonly CampoFila[],
  entrada: unknown,
  previos: Record<string, unknown> = {},
): ResultadoDatosExtra {
  if (typeof entrada !== 'object' || entrada === null || Array.isArray(entrada)) {
    return {
      ok: false,
      detalles: [{ campo: 'datosExtra', codigo: 'tipo', mensaje: 'Debe ser un objeto.' }],
    };
  }
  const datos = entrada as Record<string, unknown>;
  const detalles: DetalleError[] = [];
  const resultado: Record<string, unknown> = {};
  const activos = campos.filter((c) => c.activo);

  for (const clave of Object.keys(datos)) {
    if (activos.some((c) => c.clave === clave)) continue;
    // Un campo desactivado solo admite el valor que ya tenía (BR-21).
    const desactivado = campos.some((c) => !c.activo && c.clave === clave);
    if (desactivado && JSON.stringify(datos[clave]) === JSON.stringify(previos[clave])) {
      resultado[clave] = datos[clave];
      continue;
    }
    detalles.push({
      campo: `datosExtra.${clave}`,
      codigo: 'no_permitido',
      mensaje: 'El campo no existe o está desactivado.',
    });
  }
  for (const campo of activos) {
    const valor = datos[campo.clave];
    const vacio = valor === undefined || valor === null || valor === '';
    if (vacio) {
      if (campo.obligatorio) {
        detalles.push({
          campo: `datosExtra.${campo.clave}`,
          codigo: 'requerido',
          mensaje: `${campo.etiqueta} es obligatorio.`,
          regla: 'BR-18',
        });
      }
      continue;
    }
    const mensaje = errorDeValor(campo, valor);
    if (mensaje) {
      detalles.push({
        campo: `datosExtra.${campo.clave}`,
        codigo: 'formato',
        mensaje,
        regla: 'BR-19',
      });
      continue;
    }
    resultado[campo.clave] = valor;
  }
  // Los valores de campos desactivados que no vienen en la entrada se conservan.
  for (const clave of Object.keys(previos)) {
    if (!(clave in resultado) && campos.some((c) => !c.activo && c.clave === clave)) {
      resultado[clave] = previos[clave];
    }
  }
  return detalles.length ? { ok: false, detalles } : { ok: true, datos: resultado };
}
