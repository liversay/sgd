/** Quita los comentarios de línea y de bloque respetando las cadenas; conserva los saltos de línea. */
function quitarComentarios(fuente: string): string {
  let salida = '';
  let i = 0;
  let cadena: string | undefined;
  while (i < fuente.length) {
    const c = fuente[i] as string;
    const sig = fuente[i + 1];
    if (cadena) {
      salida += c;
      if (c === '\\' && sig !== undefined) {
        salida += sig;
        i += 2;
        continue;
      }
      if (c === cadena) cadena = undefined;
      i++;
    } else if (c === '/' && sig === '/') {
      while (i < fuente.length && fuente[i] !== '\n') i++;
    } else if (c === '/' && sig === '*') {
      const fin = fuente.indexOf('*/', i + 2);
      const hasta = fin === -1 ? fuente.length : fin + 2;
      salida += fuente.slice(i, hasta).replace(/[^\n]/g, '');
      i = hasta;
    } else {
      if (c === "'" || c === '"' || c === '`') cadena = c;
      salida += c;
      i++;
    }
  }
  return salida;
}

// Solo `it`/`test`/`describe` al inicio de línea, con modificadores que no los desactiven.
const TITULO = /^[ \t]*(?:it|test|describe)(?:\.(\w+))?\(\s*(['"`])((?:\\.|(?!\2).)*)\2/gm;
const DESACTIVADOS = new Set(['skip', 'todo', 'skipIf', 'runIf', 'fails']);

export interface TituloDePrueba {
  titulo: string;
  archivo: string;
}

export function extraerTitulos(fuente: string, archivo: string): TituloDePrueba[] {
  const titulos: TituloDePrueba[] = [];
  for (const m of quitarComentarios(fuente).matchAll(TITULO)) {
    if (m[1] && DESACTIVADOS.has(m[1])) continue;
    titulos.push({ titulo: m[3] ?? '', archivo });
  }
  return titulos;
}
