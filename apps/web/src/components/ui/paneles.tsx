import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

/** Tarjeta de resumen: el nombre del dato, un número grande y, si hace falta, un icono. */
export function TarjetaResumen({
  etiqueta,
  valor,
  nota,
  icono,
}: {
  etiqueta: string;
  valor: ReactNode;
  nota?: string;
  icono?: ReactNode;
}) {
  return (
    <div className="tarjeta flex flex-col gap-2 p-5">
      <dt className="text-muted-foreground flex items-center justify-between gap-3 text-sm font-medium">
        {etiqueta}
        {icono && (
          <span
            aria-hidden="true"
            className="bg-primary-suave text-primary grid size-8 place-items-center rounded-md [&_svg]:size-4"
          >
            {icono}
          </span>
        )}
      </dt>
      <dd className="text-3xl leading-none font-semibold tracking-tight">{valor}</dd>
      {nota && <dd className="text-muted-foreground text-xs">{nota}</dd>}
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
      className={cn('tarjeta entrar shadow-md outline-none', className)}
      {...props}
    >
      <div className="border-border flex items-center justify-between gap-4 border-b px-6 py-4">
        <h3 className="text-lg">{titulo}</h3>
        {alCerrar && (
          <Button variant="secondary" tamano="compacto" onClick={alCerrar}>
            {etiquetaCerrar}
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-5 p-6">{children}</div>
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
          <dt className="text-muted-foreground">{clave}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Texto que explica algo sin interrumpir: borde azul a la izquierda, como el «inset text» de GOV.UK. */
export function Nota({ children }: { children: ReactNode }) {
  return <div className="bg-primary-suave rounded-md px-4 py-3 text-[#2b3aa8]">{children}</div>;
}
