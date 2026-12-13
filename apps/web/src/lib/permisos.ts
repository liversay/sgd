import type { AccionPermiso, CategoriaDocumento, Modulo, PermisoEfectivo } from '@sgd/shared';

/**
 * Ayuda de interfaz (docs/06 §7): ¿hay algún permiso `módulo · acción`, y de la categoría dada si
 * se indica? No evalúa la oficina ni el tipo: la API decide en cada petición.
 */
export function tienePermiso(
  permisos: readonly PermisoEfectivo[],
  modulo: Modulo,
  accion: AccionPermiso,
  categoria?: CategoriaDocumento,
): boolean {
  return permisos.some(
    (p) =>
      p.modulo === modulo &&
      p.accion === accion &&
      (categoria === undefined || p.categoria === null || p.categoria === categoria),
  );
}
