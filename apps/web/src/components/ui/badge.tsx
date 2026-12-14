import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Etiqueta de estado: píldora tintada con un punto; el texto siempre dice el estado. */
const badgeVariants = cva(
  'inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ' +
    'before:size-1.5 before:rounded-full before:bg-current',
  {
    variants: {
      variant: {
        default: 'bg-primary-suave text-[#2b3aa8] ring-[#c9d0fb]',
        secondary: 'bg-muted text-[#475467] ring-[#d9dee8]',
        destructive: 'bg-destructive-suave text-[#a61f13] ring-[#fecdc9]',
        success: 'bg-success-suave text-[#05603a] ring-[#abefc6]',
        warning: 'bg-[#fffaeb] text-[#93370d] ring-[#fedf89]',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
