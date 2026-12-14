import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export type Miga = { texto: string; alIr?: () => void };

/** Migas de pan: dónde está la persona y cómo volver. El último elemento es la página actual. */
export function Migas({ items }: { items: Miga[] }) {
  return (
    <nav aria-label="Migas de pan">
      <ol className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem]">
        {items.map((m, i) => {
          const ultima = i === items.length - 1;
          return (
            <li key={m.texto} className="flex items-center gap-2">
              {ultima || !m.alIr ? (
                <span
                  aria-current={ultima ? 'page' : undefined}
                  className={ultima ? 'text-foreground font-medium' : undefined}
                >
                  {m.texto}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={m.alIr}
                  className="hover:text-foreground cursor-pointer"
                >
                  {m.texto}
                </button>
              )}
              {!ultima && (
                <span aria-hidden="true" className="text-muted-foreground">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export type DefPestana = { id: string; etiqueta: string };

/** Pestañas (patrón de tabs de WAI-ARIA): flechas para moverse, Inicio y Fin para los extremos. */
export function Pestanas({
  pestanas,
  activa,
  alCambiar,
  etiqueta,
  children,
}: {
  pestanas: DefPestana[];
  activa: string;
  alCambiar: (id: string) => void;
  etiqueta: string;
  children: ReactNode;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const mover = (e: KeyboardEvent, i: number) => {
    const destino =
      e.key === 'ArrowRight'
        ? (i + 1) % pestanas.length
        : e.key === 'ArrowLeft'
          ? (i - 1 + pestanas.length) % pestanas.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? pestanas.length - 1
              : -1;
    if (destino < 0) return;
    e.preventDefault();
    const p = pestanas[destino]!;
    alCambiar(p.id);
    refs.current[p.id]?.focus();
  };
  return (
    <div>
      <div
        role="tablist"
        aria-label={etiqueta}
        className="border-border flex flex-wrap gap-1 border-b"
      >
        {pestanas.map((p, i) => {
          const seleccionada = p.id === activa;
          return (
            <button
              key={p.id}
              ref={(el) => {
                refs.current[p.id] = el;
              }}
              role="tab"
              type="button"
              id={`pestana-${p.id}`}
              aria-selected={seleccionada}
              aria-controls={`panel-${p.id}`}
              tabIndex={seleccionada ? 0 : -1}
              onClick={() => alCambiar(p.id)}
              onKeyDown={(e) => mover(e, i)}
              className={cn(
                '-mb-px cursor-pointer border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors',
                seleccionada
                  ? 'border-primary text-primary'
                  : 'text-muted-foreground hover:text-foreground hover:border-input border-transparent',
              )}
            >
              {p.etiqueta}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`panel-${activa}`}
        aria-labelledby={`pestana-${activa}`}
        className="pt-5"
      >
        {children}
      </div>
    </div>
  );
}

/** Selector de una opción entre pocas (vistas, indicadores): una sola barra con la opción actual resaltada. */
export function Segmentos<T extends string>({
  opciones,
  valor,
  alCambiar,
  etiqueta,
}: {
  opciones: { id: T; etiqueta: string }[];
  valor: T;
  alCambiar: (id: T) => void;
  etiqueta: string;
}) {
  return (
    <div>
      <div
        role="group"
        aria-label={etiqueta}
        className="bg-muted border-border inline-flex max-w-full flex-wrap gap-1 rounded-lg border p-1"
      >
        {opciones.map((o) => {
          const activa = o.id === valor;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={activa}
              onClick={() => alCambiar(o.id)}
              className={cn(
                'cursor-pointer rounded-md px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
                activa
                  ? 'text-foreground bg-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {o.etiqueta}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Paginación con texto claro: «Página 2 de 7» y botones para ir y volver. */
export function Paginacion({
  pagina,
  totalPaginas,
  alCambiar,
}: {
  pagina: number;
  totalPaginas: number;
  alCambiar: (pagina: number) => void;
}) {
  if (totalPaginas <= 1) return null;
  return (
    <nav aria-label="Páginas" className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" disabled={pagina <= 1} onClick={() => alCambiar(pagina - 1)}>
        Anterior
      </Button>
      <span aria-live="polite">
        Página {pagina} de {totalPaginas}
      </span>
      <Button
        variant="secondary"
        disabled={pagina >= totalPaginas}
        onClick={() => alCambiar(pagina + 1)}
      >
        Siguiente
      </Button>
    </nav>
  );
}
