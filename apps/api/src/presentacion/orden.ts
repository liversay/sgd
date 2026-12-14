import { ErrorDeSolicitud } from '../aplicacion/errores.js';

export type CriterioOrden<C extends string> = { campo: C; descendente: boolean };

/**
 * El parámetro `orden` (docs/05 §3): campos separados por coma, `-` delante para descendente.
 * Sin parámetro devuelve `[]`; un campo que la ruta no declara, vacío o repetido da `400`.
 */
export function leerOrden<C extends string>(
  texto: string | undefined,
  permitidos: readonly C[],
): CriterioOrden<C>[] {
  if (texto === undefined) return [];
  const criterios: CriterioOrden<C>[] = [];
  for (const parte of texto.split(',')) {
    const t = parte.trim();
    const descendente = t.startsWith('-');
    const campo = (descendente ? t.slice(1) : t) as C;
    if (!permitidos.includes(campo)) {
      throw new ErrorDeSolicitud(
        `No se puede ordenar por «${t}». Campos válidos: ${permitidos.join(', ')}.`,
      );
    }
    if (criterios.some((x) => x.campo === campo)) {
      throw new ErrorDeSolicitud(`El campo «${campo}» se repite en el orden.`);
    }
    criterios.push({ campo, descendente });
  }
  return criterios;
}
