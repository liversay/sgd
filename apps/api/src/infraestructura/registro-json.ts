import type { EscribirRegistro } from '../aplicacion/procesos.js';

type Salida = { info: (linea: string) => void; error: (linea: string) => void };

const consola: Salida = {
  info: (l) => console.log(l),
  error: (l) => console.error(l),
};

/** Un `Error` no se serializa con `JSON.stringify`: se guardan su nombre, mensaje, código y pila. */
function comoDato(valor: unknown): unknown {
  if (!(valor instanceof Error)) return valor;
  const codigo = (valor as { code?: unknown }).code;
  return {
    nombre: valor.name,
    mensaje: valor.message,
    ...(codigo !== undefined && { codigo }),
    pila: valor.stack,
  };
}

/**
 * Log estructurado: una línea JSON por evento, con `hora`, `nivel` y `mensaje` primero. Lo usan
 * los procesos automáticos (docs/13 fase 4), que no tienen el `X-Request-Id` de una petición.
 */
export function crearRegistroJson(
  salida: Salida = consola,
  ahora: () => Date = () => new Date(),
): EscribirRegistro {
  return (nivel, mensaje, campos) => {
    const datos = Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, comoDato(v)]));
    salida[nivel](JSON.stringify({ hora: ahora().toISOString(), nivel, mensaje, ...datos }));
  };
}
