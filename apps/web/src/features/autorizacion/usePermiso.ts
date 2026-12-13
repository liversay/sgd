import type { AccionPermiso, CategoriaDocumento, Modulo } from '@sgd/shared';
import { tienePermiso } from '@/lib/permisos';
import { useSesion } from '@/features/autenticacion/useSesion';

/** `puede(módulo, acción, categoría?)` según los permisos de la sesión (docs/06 §7). */
export function usePermiso() {
  const { data } = useSesion();
  const permisos = data?.permisos ?? [];
  return (modulo: Modulo, accion: AccionPermiso, categoria?: CategoriaDocumento) =>
    tienePermiso(permisos, modulo, accion, categoria);
}
