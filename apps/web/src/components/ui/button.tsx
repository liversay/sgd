import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/*
 * Botones del SGD: primario sólido, secundario blanco con borde y de advertencia rojo, este último
 * solo para acciones críticas. `default` y `outline` son los nombres heredados de shadcn.
 */
const base =
  'inline-flex h-10 items-center justify-center gap-2 rounded-md border px-4 text-sm font-semibold whitespace-nowrap select-none ' +
  'cursor-pointer transition-[background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.98] ' +
  'disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0';

const primario =
  'border-transparent bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover';
const secundario =
  'border-input bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary-hover';

const buttonVariants = cva(base, {
  variants: {
    variant: {
      default: primario,
      primary: primario,
      outline: secundario,
      secondary: secundario,
      warning:
        'border-destructive/30 bg-destructive-suave text-destructive hover:border-destructive hover:bg-destructive hover:text-white',
      link: 'h-auto border-0 bg-transparent p-0 font-medium text-primary underline-offset-4 hover:underline active:scale-100',
    },
    tamano: {
      normal: '',
      compacto: 'h-8 px-3 text-[0.8125rem]',
    },
  },
  defaultVariants: { variant: 'default', tamano: 'normal' },
});

export function Button({
  className,
  variant,
  tamano,
  type = 'button',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(buttonVariants({ variant, tamano }), className)}
      {...props}
    />
  );
}
