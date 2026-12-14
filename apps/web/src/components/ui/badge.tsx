import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Etiqueta de estado de GOV.UK: fondo tintado, texto oscuro, mayúsculas pequeñas y en negrita. */
const badgeVariants = cva(
  'inline-flex w-fit items-center px-2 py-0.5 text-sm leading-tight font-bold tracking-wide uppercase whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'bg-[#d2e2f1] text-[#144e81]',
        secondary: 'bg-[#eeefef] text-[#282d30]',
        destructive: 'bg-[#f6d7d2] text-[#942514]',
        success: 'bg-[#cce2d8] text-[#005a30]',
        warning: 'bg-[#fff7bf] text-[#594d00]',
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
