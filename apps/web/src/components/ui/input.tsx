import type { ComponentProps } from 'react';
import { formatoMonto, montoConComas, montoEscrito } from '@/lib/formato';
import { cn } from '@/lib/utils';

/** Campo de texto: borde fino, radio suave y halo del color de acción al enfocar. */
export const campo =
  'block min-h-10 w-full min-w-0 rounded-md border border-input bg-card px-3 py-2 text-sm shadow-xs outline-none ' +
  'transition-[border-color,box-shadow] duration-150 hover:border-muted-foreground/50 ' +
  'focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:outline-none ' +
  'disabled:bg-muted disabled:text-muted-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-destructive/15';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      data-slot="input"
      className={cn(
        campo,
        'file:bg-muted file:mr-3 file:rounded-sm file:border-0 file:px-3 file:py-1 file:text-sm file:font-medium',
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, rows = 4, ...props }: ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" rows={rows} className={cn(campo, className)} {...props} />;
}

/** Selector: la flecha y su espacio al borde los pone `index.css` (`select[data-slot='select']`). */
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select data-slot="select" className={cn(campo, 'cursor-pointer', className)} {...props} />
  );
}

/**
 * Campo de monto en balboas: se muestra como `100,000.00` (comas en los miles y dos decimales al
 * salir del campo). `value` y `onChange` manejan el valor sin comas (`100000.00`), que es el que se
 * valida y se envía.
 */
export function InputMonto({
  value,
  onChange,
  onBlur,
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onChange: (crudo: string) => void;
}) {
  return (
    <input
      data-slot="input"
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={cn(campo, 'tabular-nums', className)}
      value={montoConComas(value)}
      onChange={(e) => onChange(montoEscrito(e.target.value))}
      onBlur={(e) => {
        if (value && value !== '.') onChange(formatoMonto(value).replace(/,/g, ''));
        onBlur?.(e);
      }}
      {...props}
    />
  );
}
