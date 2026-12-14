import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

/** Tarjeta de resumen: un dato grande con su nombre y, si hace falta, una nota. */
export function TarjetaResumen({
  etiqueta,
  valor,
  nota,
}: {
  etiqueta: string;
  valor: ReactNode;
  nota?: string;
}) {
  return (
    <div className="border-border flex flex-col gap-1 border-2 p-4">
      <dt className="text-muted-foreground">{etiqueta}</dt>
      <dd className="text-3xl leading-none font-bold">{valor}</dd>
      {nota && <dd className="text-muted-foreground text-sm">{nota}</dd>}
    </div>
  );
}

/** Panel de detalle: un registro abierto, con su título, una línea azul arriba y el botón de cerrar. */
export function PanelDetalle({
  titulo,
  alCerrar,
  etiquetaCerrar = 'Cerrar el detalle',
  children,
  className,
  ...props
}: {
  titulo: ReactNode;
  alCerrar?: () => void;
  etiquetaCerrar?: string;
  children: ReactNode;
  className?: string;
} & Omit<React.ComponentProps<'section'>, 'title'>) {
  const ref = useRef<HTMLElement>(null);
  // Al abrirse el panel, el foco va a él: quien navega con teclado o lector lo encuentra de inmediato.
  useEffect(() => {
    ref.current?.focus({ preventScroll: false });
  }, []);
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className={cn('border-primary border-t-[5px] border-x-2 border-b-2 outline-none', className)}
      {...props}
    >
      <div className="border-border flex items-start justify-between gap-4 border-b px-5 py-3">
        <h3 className="text-xl">{titulo}</h3>
        {alCerrar && (
          <Button variant="secondary" tamano="compacto" onClick={alCerrar}>
            {etiquetaCerrar}
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-4 p-5">{children}</div>
    </section>
  );
}

/** Lista de resumen (pares nombre y valor), como el «summary list» de GOV.UK. */
export function ListaResumen({ filas }: { filas: [string, ReactNode][] }) {
  return (
    <dl className="flex flex-col">
      {filas.map(([clave, valor]) => (
        <div
          key={clave}
          className="border-border grid gap-1 border-b py-2 sm:grid-cols-[14rem_1fr] sm:gap-4"
        >
          <dt className="font-bold">{clave}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Texto que explica algo sin interrumpir: borde azul a la izquierda, como el «inset text» de GOV.UK. */
export function Nota({ children }: { children: ReactNode }) {
  return <div className="border-border border-l-[10px] py-1 pl-4">{children}</div>;
}
