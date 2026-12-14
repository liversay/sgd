/**
 * Presupuesto de tamaño de la SPA (docs/13 fase 3). La carga inicial es lo que pide `index.html`
 * (el script de entrada, la hoja de estilos y los `modulepreload`); el resto son las secciones que
 * se descargan al abrirlas. Los tamaños son comprimidos con gzip, como viajan por la red.
 */
export type Archivo = { nombre: string; bytesGzip: number };
export type Limites = { inicialKb: number; seccionKb: number };

export const LIMITES: Limites = { inicialKb: 160, seccionKb: 40 };

const kb = (bytes: number) => bytes / 1024;
const fmt = (bytes: number) => `${kb(bytes).toFixed(1)} KB`;

/** Las rutas de `/assets/…` que `index.html` carga de entrada. */
export function archivosIniciales(html: string): string[] {
  const rutas = [
    ...html.matchAll(/<script[^>]*\bsrc="\/assets\/([^"]+)"/g),
    ...html.matchAll(
      /<link[^>]*\brel="(?:stylesheet|modulepreload)"[^>]*\bhref="\/assets\/([^"]+)"/g,
    ),
  ].map((m) => m[1]!);
  return [...new Set(rutas)];
}

/** Errores del presupuesto (vacío si se cumple) y un resumen para el log. */
export function revisarPresupuesto(
  archivos: Archivo[],
  iniciales: string[],
  limites: Limites = LIMITES,
): { errores: string[]; resumen: string } {
  const errores: string[] = [];
  const faltan = iniciales.filter((n) => !archivos.some((a) => a.nombre === n));
  if (faltan.length) errores.push(`index.html pide archivos que no están: ${faltan.join(', ')}`);

  const inicial = archivos.filter((a) => iniciales.includes(a.nombre));
  const totalInicial = inicial.reduce((s, a) => s + a.bytesGzip, 0);
  if (kb(totalInicial) > limites.inicialKb) {
    errores.push(
      `La carga inicial pesa ${fmt(totalInicial)} (gzip); el límite es ${limites.inicialKb} KB.`,
    );
  }
  const secciones = archivos.filter(
    (a) => !iniciales.includes(a.nombre) && a.nombre.endsWith('.js'),
  );
  for (const a of secciones) {
    if (kb(a.bytesGzip) > limites.seccionKb) {
      errores.push(
        `${a.nombre} pesa ${fmt(a.bytesGzip)} (gzip); el límite por sección es ${limites.seccionKb} KB.`,
      );
    }
  }
  const mayor = secciones.reduce((m, a) => Math.max(m, a.bytesGzip), 0);
  const resumen = `Carga inicial ${fmt(totalInicial)} de ${limites.inicialKb} KB; sección más grande ${fmt(mayor)} de ${limites.seccionKb} KB (gzip).`;
  return { errores, resumen };
}
