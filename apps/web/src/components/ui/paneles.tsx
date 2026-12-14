import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

/** Tarjeta de resumen: el nombre del dato, un número grande y, si hace falta, un icono. */
const TONOS = {
  normal: { icono: 'bg-primary-suave text-primary', valor: '' },
  aviso: { icono: 'bg-[#fffaeb] text-[#b54708]', valor: 'text-[#93370d]' },
  critico: { icono: 'bg-destructive-suave text-destructive', valor: 'text-destructive' },
} as const;

export function TarjetaResumen({
  etiqueta,
  valor,
  nota,
  icono,
  tono = 'normal',
  enlace,
}: {
  etiqueta: string;
  valor: ReactNode;
  nota?: string;
  icono?: ReactNode;
  /** `aviso` y `critico` solo se aplican cuando hay algo que atender (el valor no es cero). */
  tono?: keyof typeof TONOS;
  /** Si se da, toda la tarjeta lleva a esa dirección. */
  enlace?: { href: string; texto: string };
}) {
  const t = TONOS[tono];
  return (
    <div
      className={cn(
        'tarjeta relative flex flex-col gap-2 p-5',
        enlace && 'hover:border-primary/40 transition-[border-color,box-shadow] hover:shadow-md',
      )}
    >
      <dt className="text-muted-foreground flex items-start justify-between gap-3 text-sm font-medium">
        {etiqueta}
        {icono && (
          <span
            aria-hidden="true"
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-md [&_svg]:size-4',
              t.icono,
            )}
          >
            {icono}
          </span>
        )}
      </dt>
      <dd
        className={cn('text-3xl leading-none font-semibold tracking-tight tabular-nums', t.valor)}
      >
        {valor}
      </dd>
      {nota && <dd className="text-muted-foreground text-xs">{nota}</dd>}
      {enlace && (
        <dd className="mt-1 text-xs font-medium">
          <a href={enlace.href} className="after:absolute after:inset-0">
            {enlace.texto}
          </a>
        </dd>
      )}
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
