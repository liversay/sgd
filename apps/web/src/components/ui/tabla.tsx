import { useMemo, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Tabla de datos de GOV.UK: encabezado en negrita con línea gruesa y filas separadas por una línea fina. */
export function Tabla({
  titulo,
  children,
  className,
}: {
  /** Nombre accesible de la tabla. */
  titulo: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className="overflow-x-auto" role="region" aria-label={titulo} tabIndex={0}>
      <table className={cn('w-full border-collapse text-left text-base', className)}>
        <caption className="sr-only">{titulo}</caption>
        {children}
      </table>
    </div>
  );
}

export const Th = ({ children, className, ...props }: React.ComponentProps<'th'>) => (
  <th
    scope="col"
    className={cn('border-foreground border-b-2 px-3 py-2 align-bottom font-bold', className)}
    {...props}
  >
    {children}
  </th>
);

export const Td = ({ className, ...props }: React.ComponentProps<'td'>) => (
  <td className={cn('border-border border-b px-3 py-2.5 align-top', className)} {...props} />
);

export type Orden = { clave: string; direccion: 'ascending' | 'descending' } | null;

/** Encabezado que se puede ordenar: un botón dentro del `th`, con `aria-sort`. */
export function ThOrdenable({
  clave,
  orden,
  alOrdenar,
  children,
}: {
  clave: string;
  orden: Orden;
  alOrdenar: (clave: string) => void;
  children: ReactNode;
}) {
  const activo = orden?.clave === clave ? orden.direccion : 'none';
  return (
    <th
      scope="col"
      aria-sort={activo}
      className="border-foreground border-b-2 px-3 py-2 align-bottom font-bold"
    >
      <button
        type="button"
        onClick={() => alOrdenar(clave)}
        className="text-primary hover:text-primary-hover inline-flex items-center gap-1 font-bold underline underline-offset-[0.18em]"
      >
        {children}
        <span aria-hidden="true" className="text-muted-foreground text-sm no-underline">
          {activo === 'ascending' ? '▲' : activo === 'descending' ? '▼' : '↕'}
        </span>
      </button>
    </th>
  );
}

const comparar = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a ?? '').localeCompare(String(b ?? ''), 'es', { numeric: true, sensitivity: 'base' });

/** Ordena filas por una clave: primer clic ascendente, segundo descendente, tercero sin orden. */
export function useOrden<T>(filas: T[], valor: (fila: T, clave: string) => unknown) {
  const [orden, setOrden] = useState<Orden>(null);
  const ordenadas = useMemo(() => {
    if (!orden) return filas;
    const signo = orden.direccion === 'ascending' ? 1 : -1;
    return [...filas].sort(
      (a, b) => signo * comparar(valor(a, orden.clave), valor(b, orden.clave)),
    );
    // `valor` es estable por pantalla.
  }, [filas, orden]);
  const alternar = (clave: string) =>
    setOrden((o) =>
      o?.clave !== clave
        ? { clave, direccion: 'ascending' }
        : o.direccion === 'ascending'
          ? { clave, direccion: 'descending' }
          : null,
    );
  return { orden, alternar, filas: ordenadas };
}
