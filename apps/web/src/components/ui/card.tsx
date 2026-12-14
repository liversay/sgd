import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Contenedor plano con borde de 2 px: sin sombra y sin radio. */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn('bg-card text-card-foreground flex flex-col gap-4 border-2 py-5', className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="card-content" className={cn('px-5', className)} {...props} />;
}
