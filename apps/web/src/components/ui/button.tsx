import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/*
 * Botones del SGD (patrón GOV.UK): primario azul sólido, secundario gris y de advertencia rojo,
 * este último solo para acciones críticas. Todos con una base de 2 px que da relieve sin sombra difusa.
 * `default` y `outline` son los nombres heredados de shadcn: equivalen a primario y secundario.
 */
const base =
  'inline-flex min-h-11 items-center justify-center px-4 py-2 text-base leading-tight font-bold whitespace-nowrap select-none ' +
  'border-2 border-transparent transition-colors disabled:pointer-events-none disabled:opacity-50 ' +
  'active:translate-y-0.5 active:shadow-none';

const primario =
  'bg-primary text-primary-foreground shadow-[0_2px_0_#0b2a4a] hover:bg-primary-hover';
const secundario =
  'bg-secondary text-secondary-foreground shadow-[0_2px_0_#929191] hover:bg-secondary-hover';

const buttonVariants = cva(base, {
  variants: {
    variant: {
      default: primario,
      primary: primario,
      outline: secundario,
      secondary: secundario,
      warning: 'bg-destructive text-white shadow-[0_2px_0_#55150b] hover:bg-destructive-hover',
      link: 'min-h-0 border-0 bg-transparent p-0 font-normal text-primary underline underline-offset-[0.18em] shadow-none hover:text-primary-hover active:translate-y-0',
    },
    tamano: {
      normal: '',
      compacto: 'min-h-9 px-3 py-1 text-sm',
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
