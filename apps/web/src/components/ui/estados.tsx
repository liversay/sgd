import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

/** Estado de carga: texto visible y anunciado, con un indicador que respeta «reducir movimiento». */
export function EstadoCarga({
  texto = 'Cargando…',
  className,
}: {
  texto?: string;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn('text-muted-foreground flex items-center gap-3 py-3', className)}
    >
      <span
        aria-hidden="true"
        className="border-border border-t-primary size-5 animate-spin rounded-full border-[3px] motion-reduce:animate-none"
      />
      {texto}
    </p>
  );
}

/** Estado vacío: dice qué falta y, si se puede, qué hacer. */
export function EstadoVacio({
  titulo,
  texto,
  children,
}: {
  titulo?: string;
  texto: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="border-border flex flex-col items-start gap-2 border-2 border-dashed p-5">
      {titulo && <h3 className="text-lg">{titulo}</h3>}
      <p className="text-muted-foreground">{texto}</p>
      {children}
    </div>
  );
}

/** Estado de error: el mensaje en lenguaje claro y una salida (reintentar). */
export function EstadoError({
  mensaje,
  alReintentar,
}: {
  mensaje: string;
  alReintentar?: () => void;
}) {
  return (
    <div className="border-destructive flex flex-col items-start gap-3 border-[5px] p-4">
      <p role="alert" className="font-bold">
        {mensaje}
      </p>
      {alReintentar && (
        <Button variant="secondary" onClick={alReintentar}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

/** Sin permiso: lo dice sin rodeos y no ofrece acciones. */
export function SinPermiso({ texto }: { texto?: string }) {
  return (
    <div role="alert" className="border-border flex flex-col gap-2 border-2 p-5">
      <h2 className="text-xl">No tiene acceso a esta sección</h2>
      <p>
        {texto ??
          'Su usuario no tiene permiso para ver esta sección. Si lo necesita, pida acceso al administrador del sistema.'}
      </p>
    </div>
  );
}

/**
 * Resuelve de una vez los cuatro estados de una consulta: carga, error, vacío y datos.
 * `vacio` decide cuándo no hay nada que mostrar.
 */
export function EstadosConsulta<T>({
  consulta,
  vacio,
  textoVacio,
  textoCarga,
  textoError,
  children,
}: {
  consulta: UseQueryResult<T>;
  vacio?: (datos: T) => boolean;
  textoVacio: ReactNode;
  textoCarga?: string;
  textoError?: string;
  children: (datos: T) => ReactNode;
}) {
  if (consulta.isPending) return <EstadoCarga {...(textoCarga && { texto: textoCarga })} />;
  if (consulta.isError) {
    return (
      <EstadoError
        mensaje={textoError ?? consulta.error.message}
        alReintentar={() => void consulta.refetch()}
      />
    );
  }
  const datos = consulta.data;
  if (vacio ? vacio(datos) : Array.isArray(datos) && datos.length === 0) {
    return <EstadoVacio texto={textoVacio} />;
  }
  return <>{children(datos)}</>;
}
