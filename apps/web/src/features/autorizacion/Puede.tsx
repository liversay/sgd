import type { AccionPermiso, CategoriaDocumento, Modulo } from '@sgd/shared';
import type { ReactNode } from 'react';
import { usePermiso } from './usePermiso';

/** Muestra `children` solo si hay un permiso así. No sustituye la verificación del servidor. */
export function Puede({
  modulo,
  accion,
  categoria,
  children,
  si = null,
}: {
  modulo: Modulo;
  accion: AccionPermiso;
  categoria?: CategoriaDocumento;
  children: ReactNode;
  /** Qué mostrar si no hay permiso (por defecto, nada). */
  si?: ReactNode;
}) {
  return usePermiso()(modulo, accion, categoria) ? children : si;
}

export function SinAcceso() {
  return (
    <p role="alert" className="text-muted-foreground">
      Sin acceso: su usuario no tiene permiso para ver esta sección.
    </p>
  );
}
