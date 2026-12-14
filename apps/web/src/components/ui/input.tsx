import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Borde de 2 px negro, sin radio: el campo de GOV.UK. El error lo marca en rojo. */
export const campo =
  'block min-h-11 w-full min-w-0 border-2 border-input bg-background px-2.5 py-1.5 text-base ' +
  'disabled:bg-muted disabled:text-muted-foreground aria-[invalid=true]:border-destructive';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input data-slot="input" className={cn(campo, className)} {...props} />;
}

export function Textarea({ className, rows = 4, ...props }: ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" rows={rows} className={cn(campo, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select data-slot="select" className={cn(campo, 'pr-8', className)} {...props} />;
}
