/**
 * Barras horizontales de una sola serie (docs/08). Un solo color porque solo hay una medida;
 * cada barra lleva su nombre y su valor en texto, y la tabla de debajo da el resto de columnas.
 */
const MAXIMO = 12;
const PREFERIDAS = [
  'total',
  'cantidad',
  'documentos',
  'pendientes',
  'registrados',
  'monto',
  'porcentaje',
];

const numero = (v: unknown): number | null =>
  typeof v === 'number' ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? Number(v) : null;

const nombreDe = (v: unknown): string | null => {
  if (typeof v === 'string') return numero(v) === null && v !== '' ? v : null;
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const n = o.nombre ?? o.descripcion ?? o.nombreCompleto ?? o.razonSocial ?? o.codigo;
  return typeof n === 'string' ? n : null;
};

/** Elige la columna que nombra cada fila y la que se mide; `null` si no hay nada que graficar. */
export function serieDe(filas: unknown[]) {
  if (filas.length < 2) return null;
  const objetos = filas as Record<string, unknown>[];
  if (objetos.some((f) => typeof f !== 'object' || f === null)) return null;
  const claves = Object.keys(objetos[0]!);
  const rotulo = claves.find(
    (c) => !/id$/i.test(c) && objetos.every((f) => nombreDe(f[c]) !== null),
  );
  const medibles = claves.filter((c) => objetos.every((f) => numero(f[c]) !== null));
  const medida = PREFERIDAS.find((p) => medibles.includes(p)) ?? medibles[0];
  if (!rotulo || !medida) return null;
  const puntos = objetos.map((f) => ({ nombre: nombreDe(f[rotulo])!, valor: numero(f[medida])! }));
  return puntos.some((p) => p.valor > 0) ? { medida, puntos } : null;
}

export function Barras({
  titulo,
  puntos,
}: {
  titulo: string;
  puntos: { nombre: string; valor: number }[];
}) {
  const visibles = puntos.slice(0, MAXIMO);
  const tope = Math.max(...visibles.map((p) => p.valor));
  return (
    <figure className="tarjeta flex flex-col gap-3 p-5" aria-label={titulo}>
      <figcaption className="text-muted-foreground text-sm font-medium">{titulo}</figcaption>
      <ul className="flex flex-col gap-2">
        {visibles.map((p, i) => (
          <li
            key={`${p.nombre}-${i}`}
            title={`${p.nombre}: ${p.valor}`}
            className="hover:bg-muted grid grid-cols-[minmax(0,14rem)_1fr] items-center gap-3 rounded-sm text-sm"
          >
            <span className="truncate">{p.nombre}</span>
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="bg-primary h-3.5 rounded-r-[4px]"
                style={{ width: `${(p.valor / tope) * 85}%` }}
              />
              <span className="tabular-nums">{p.valor}</span>
            </span>
          </li>
        ))}
      </ul>
      {puntos.length > visibles.length && (
        <p className="text-muted-foreground text-xs">
          Se grafican {visibles.length} de {puntos.length}; la tabla los tiene todos.
        </p>
      )}
    </figure>
  );
}
