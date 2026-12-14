import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Label } from './label';

/** Lo que el campo recibe para quedar enlazado con su etiqueta, su ayuda y su error. */
export type PropsCampo = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
};

/**
 * Campo de formulario completo (GOV.UK): etiqueta visible, ayuda opcional y, si hay error,
 * el mensaje junto al campo con una marca roja. El error empieza con «Error:» para lectores de pantalla.
 */
export function Campo({
  id,
  etiqueta,
  ayuda,
  error,
  opcional,
  className,
  children,
}: {
  id: string;
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  error?: string | undefined;
  opcional?: boolean;
  className?: string;
  children: (props: PropsCampo) => ReactNode;
}) {
  const ids = [ayuda ? `${id}-ayuda` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      className={cn(
        'flex flex-col gap-1.5',
        error && 'border-l-[5px] border-destructive pl-3',
        className,
      )}
    >
      <Label htmlFor={id}>
        {etiqueta}
        {opcional && <span className="text-muted-foreground font-normal"> (opcional)</span>}
      </Label>
      {ayuda && (
        <p id={`${id}-ayuda`} className="text-muted-foreground text-base leading-snug">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-destructive font-bold">
          <span className="sr-only">Error: </span>
          {error}
        </p>
      )}
      {children({
        id,
        ...(ids && { 'aria-describedby': ids }),
        ...(error && { 'aria-invalid': true as const }),
      })}
    </div>
  );
}

/** Grupo de opciones (casillas o botones de opción) con su pregunta como leyenda. */
export function Grupo({
  id,
  leyenda,
  ayuda,
  error,
  children,
}: {
  id: string;
  leyenda: ReactNode;
  ayuda?: ReactNode;
  error?: string | undefined;
  children: ReactNode;
}) {
  const ids = [ayuda ? `${id}-ayuda` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ');
  return (
    <fieldset
      id={id}
      tabIndex={-1}
      {...(ids && { 'aria-describedby': ids })}
      className={cn('flex flex-col gap-1.5', error && 'border-l-[5px] border-destructive pl-3')}
    >
      <legend className="text-base leading-tight font-bold">{leyenda}</legend>
      {ayuda && (
        <p id={`${id}-ayuda`} className="text-muted-foreground leading-snug">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-destructive font-bold">
          <span className="sr-only">Error: </span>
          {error}
        </p>
      )}
      <div className="flex flex-col">{children}</div>
    </fieldset>
  );
}

const opcion =
  'flex min-h-11 items-center gap-3 py-1 text-base cursor-pointer [&>input]:size-6 [&>input]:shrink-0 [&>input]:accent-primary [&>input]:cursor-pointer';

export function Casilla({
  etiqueta,
  ...props
}: { etiqueta: ReactNode } & Omit<React.ComponentProps<'input'>, 'type'>) {
  return (
    <label className={opcion}>
      <input type="checkbox" {...props} />
      <span>{etiqueta}</span>
    </label>
  );
}

export function OpcionUnica({
  etiqueta,
  ...props
}: { etiqueta: ReactNode } & Omit<React.ComponentProps<'input'>, 'type'>) {
  return (
    <label className={opcion}>
      <input type="radio" {...props} />
      <span>{etiqueta}</span>
    </label>
  );
}
