/**
 * Gráficos del SIG (docs/08), sin librería. El texto va siempre en tinta, nunca en el color de la
 * serie; con dos o más series hay leyenda, y cada gráfico acompaña a la tabla con los mismos datos.
 */
import { useState, type ReactNode } from 'react';

/** Paleta categórica validada (orden fijo) y colores reservados de estado. */
export const SERIES = ['#3b4fe0', '#eb6834', '#1baf7a', '#eda100', '#8b5cf6', '#d6336c'] as const;
export const ESTADO_PLAZO = { porVencer: '#dc6803', vencido: '#c9281a' } as const;
/** Un solo tono, de claro a oscuro, para tramos ordenados. */
export const TRAMOS_ROJOS = ['#f7b0aa', '#ee6a5f', '#c9281a', '#7a140b'] as const;

export type Serie = { nombre: string; color: string };

const texto = (n: number) => n.toLocaleString('es-PA', { maximumFractionDigits: 2 });

function Figura({
  titulo,
  series,
  children,
}: {
  titulo: string;
  series?: Serie[];
  children: ReactNode;
}) {
  return (
    <figure className="tarjeta flex flex-col gap-4 p-5" aria-label={titulo}>
      <figcaption className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-semibold">{titulo}</span>
        {series && series.length > 1 && (
          <ul className="text-muted-foreground flex flex-wrap gap-3 text-xs" aria-label="Leyenda">
            {series.map((s) => (
              <li key={s.nombre} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-sm"
                  style={{ background: s.color }}
                />
                {s.nombre}
              </li>
            ))}
          </ul>
        )}
      </figcaption>
      {children}
    </figure>
  );
}

const fila = 'grid grid-cols-[minmax(0,13rem)_1fr] items-center gap-3 text-sm';

export type Punto = {
  nombre: string;
  valor: number;
  /** Texto que acompaña la barra, si no basta el número. */
  etiqueta?: string;
  /** Segundo dato marcado sobre la misma escala (por ejemplo el percentil 90). */
  marca?: number;
};

const MAXIMO = 12;

/** Barras horizontales de una sola medida, con una línea de referencia opcional (meta o plazo). */
export function Barras({
  titulo,
  puntos,
  referencia,
}: {
  titulo: string;
  puntos: Punto[];
  referencia?: { valor: number; etiqueta: string };
}) {
  if (puntos.length === 0) return null;
  const visibles = puntos.slice(0, MAXIMO);
  const tope = Math.max(
    1e-9,
    referencia?.valor ?? 0,
    ...visibles.map((p) => Math.max(p.valor, p.marca ?? 0)),
  );
  const ancho = (v: number) => `${(v / tope) * 100}%`;
  return (
    <Figura titulo={titulo}>
      <ul className="flex flex-col gap-2">
        {visibles.map((p, i) => (
          <li
            key={`${p.nombre}-${i}`}
            title={`${p.nombre}: ${p.etiqueta ?? texto(p.valor)}`}
            className={fila}
          >
            <span className="truncate">{p.nombre}</span>
            <span className="flex items-center gap-3">
              <span className="relative h-3.5 flex-1">
                <span
                  aria-hidden="true"
                  className="bg-primary absolute inset-y-0 left-0 rounded-r-[4px]"
                  style={{ width: ancho(p.valor) }}
                />
                {p.marca !== undefined && (
                  <span
                    aria-hidden="true"
                    className="bg-foreground absolute -inset-y-1 w-0.5"
                    style={{ left: ancho(p.marca) }}
                  />
                )}
                {referencia && (
                  <span
                    aria-hidden="true"
                    className="border-muted-foreground absolute -inset-y-1 border-l border-dashed"
                    style={{ left: ancho(referencia.valor) }}
                  />
                )}
              </span>
              <span className="min-w-16 text-right tabular-nums">
                {p.etiqueta ?? texto(p.valor)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {referencia && (
        <p className="text-muted-foreground text-xs">Línea punteada: {referencia.etiqueta}.</p>
      )}
      {puntos.length > visibles.length && (
        <p className="text-muted-foreground text-xs">
          Se grafican {visibles.length} de {puntos.length}; la tabla los tiene todos.
        </p>
      )}
    </Figura>
  );
}

export type FilaSeries = { nombre: string; valores: number[] };

/** Barras por categoría con varias series: apiladas (partes de un total) o una junto a otra. */
export function Apiladas({
  titulo,
  filas,
  series,
  agrupadas = false,
}: {
  titulo: string;
  filas: FilaSeries[];
  series: Serie[];
  agrupadas?: boolean;
}) {
  if (filas.length === 0) return null;
  const visibles = filas.slice(0, MAXIMO);
  const suma = (f: FilaSeries) => f.valores.reduce((a, b) => a + b, 0);
  const tope = Math.max(1, ...visibles.map((f) => (agrupadas ? Math.max(...f.valores) : suma(f))));
  const detalle = (f: FilaSeries) =>
    series.map((s, i) => `${s.nombre} ${texto(f.valores[i] ?? 0)}`).join(', ');
  return (
    <Figura titulo={titulo} series={series}>
      <ul className="flex flex-col gap-3">
        {visibles.map((f, n) => (
          <li key={`${f.nombre}-${n}`} title={`${f.nombre}: ${detalle(f)}`} className={fila}>
            <span className="truncate">{f.nombre}</span>
            <span className="sr-only">{detalle(f)}</span>
            {agrupadas ? (
              <span aria-hidden="true" className="flex flex-col gap-0.5">
                {series.map((s, i) => (
                  <span key={s.nombre} className="flex items-center gap-2">
                    <span
                      className="h-2.5 rounded-r-[4px]"
                      style={{
                        width: `${((f.valores[i] ?? 0) / tope) * 85}%`,
                        background: s.color,
                      }}
                    />
                    <span className="text-xs tabular-nums">{texto(f.valores[i] ?? 0)}</span>
                  </span>
                ))}
              </span>
            ) : (
              <span aria-hidden="true" className="flex items-center gap-2">
                <span className="flex h-3.5 gap-0.5" style={{ width: `${(suma(f) / tope) * 85}%` }}>
                  {series.map((s, i) =>
                    f.valores[i] ? (
                      <span
                        key={s.nombre}
                        className="last:rounded-r-[4px]"
                        style={{ flexGrow: f.valores[i], background: s.color }}
                      />
                    ) : null,
                  )}
                </span>
                <span className="tabular-nums">{texto(suma(f))}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Figura>
  );
}

/** Líneas en el tiempo sobre un solo eje. Al pasar o enfocar un período se leen sus valores. */
export function Lineas({
  titulo,
  periodos,
  series,
}: {
  titulo: string;
  periodos: string[];
  series: (Serie & { valores: number[] })[];
}) {
  const [activo, setActivo] = useState<number | null>(null);
  if (periodos.length === 0) return null;
  const tope = Math.max(1, ...series.flatMap((s) => s.valores));
  const [W, H, M] = [640, 180, 28];
  const x = (i: number) =>
    M + (periodos.length === 1 ? (W - 2 * M) / 2 : (i * (W - 2 * M)) / (periodos.length - 1));
  const y = (v: number) => H - 18 - (v / tope) * (H - 34);
  const elegido = activo ?? periodos.length - 1;
  return (
    <Figura titulo={titulo} series={series}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={titulo}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={M} x2={W - M} y1={y(tope * f)} y2={y(tope * f)} stroke="#e4e7ee" />
            <text x={M - 6} y={y(tope * f) + 3} textAnchor="end" fontSize="9" fill="#5b6475">
              {texto(Math.round(tope * f))}
            </text>
          </g>
        ))}
        {activo !== null && (
          <line x1={x(activo)} x2={x(activo)} y1={10} y2={H - 18} stroke="#cfd4de" />
        )}
        {series.map((s) => (
          <g key={s.nombre}>
            <polyline
              fill="none"
              stroke={s.color}
              strokeWidth="2"
              points={s.valores.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
            />
            {s.valores.map((v, i) => (
              <circle
                key={i}
                cx={x(i)}
                cy={y(v)}
                r="4"
                fill={s.color}
                stroke="#fff"
                strokeWidth="2"
              />
            ))}
          </g>
        ))}
        {periodos.map((p, i) => (
          <g key={p}>
            {(periodos.length <= 8 || i % Math.ceil(periodos.length / 8) === 0) && (
              <text x={x(i)} y={H - 4} textAnchor="middle" fontSize="9" fill="#5b6475">
                {p}
              </text>
            )}
            <rect
              x={x(i) - (W - 2 * M) / periodos.length / 2}
              y={0}
              width={(W - 2 * M) / periodos.length}
              height={H}
              fill="transparent"
              tabIndex={0}
              aria-label={`${p}: ${series.map((s) => `${s.nombre} ${texto(s.valores[i] ?? 0)}`).join(', ')}`}
              onMouseEnter={() => setActivo(i)}
              onFocus={() => setActivo(i)}
              onMouseLeave={() => setActivo(null)}
              onBlur={() => setActivo(null)}
            />
          </g>
        ))}
      </svg>
      <p className="text-muted-foreground text-xs tabular-nums">
        {periodos[elegido]}:{' '}
        {series.map((s) => `${s.nombre} ${texto(s.valores[elegido] ?? 0)}`).join(' · ')}
      </p>
    </Figura>
  );
}

export type Nodo = { grupo: string; nombre: string; valor: number; etiqueta: string };

/** Mapa de árbol de dos niveles: el ancho de cada grupo y el alto de cada parte son su monto. */
export function Treemap({ titulo, nodos }: { titulo: string; nodos: Nodo[] }) {
  const grupos = new Map<string, Nodo[]>();
  for (const n of nodos.filter((x) => x.valor > 0))
    grupos.set(n.grupo, [...(grupos.get(n.grupo) ?? []), n]);
  if (grupos.size === 0) return null;
  const orden = [...grupos.entries()]
    .map(([grupo, xs]) => ({
      grupo,
      total: xs.reduce((a, b) => a + b.valor, 0),
      xs: xs.sort((a, b) => b.valor - a.valor),
    }))
    .sort((a, b) => b.total - a.total);
  return (
    <Figura titulo={titulo}>
      <ul className="flex h-64 gap-0.5">
        {orden.map((g) => (
          <li key={g.grupo} className="flex min-w-16 flex-col gap-0.5" style={{ flex: g.total }}>
            <span className="truncate text-xs font-semibold">{g.grupo}</span>
            <ul className="flex min-h-0 flex-1 flex-col gap-0.5">
              {g.xs.map((n) => (
                <li
                  key={n.nombre}
                  title={`${g.grupo} · ${n.nombre}: ${n.etiqueta}`}
                  className="bg-primary-suave min-h-9 overflow-hidden rounded-sm px-2 py-1 text-xs"
                  style={{ flex: n.valor }}
                >
                  <span className="block truncate font-medium">{n.nombre}</span>
                  <span className="text-muted-foreground block truncate tabular-nums">
                    {n.etiqueta}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Figura>
  );
}
