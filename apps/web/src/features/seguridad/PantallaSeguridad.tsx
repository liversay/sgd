import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Label } from '@/components/ui/label';
import { listarRoles } from '@/lib/seguridad-api';
import { Puede, SinAcceso } from '@/features/autorizacion/Puede';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { AsignacionRoles } from './AsignacionRoles';
import { EditorPermisos } from './EditorPermisos';
import { SeccionRoles } from './SeccionRoles';

/** Seguridad: roles, permisos por rol y roles de cada usuario (docs/06 §3, §7). */
export function PantallaSeguridad() {
  return (
    <Puede modulo="SEGURIDAD" accion="VER" si={<SinAcceso />}>
      <Contenido />
    </Puede>
  );
}

function Contenido() {
  const puede = usePermiso();
  const roles = useQuery({ queryKey: ['seguridad', 'roles'], queryFn: listarRoles });
  const [elegido, setElegido] = useState<string>('');

  if (roles.isPending) return <p role="status">Cargando roles…</p>;
  if (roles.isError) {
    return (
      <p role="alert" className="text-destructive">
        No se pudieron cargar los roles.
      </p>
    );
  }
  const puedeConfigurar = puede('SEGURIDAD', 'CONFIGURAR');
  const rolId = elegido || roles.data[0]?.id;

  return (
    <div className="flex flex-col gap-8">
      <h2 className="text-xl font-semibold">Seguridad</h2>
      <SeccionRoles
        roles={roles.data}
        puedeCrear={puede('SEGURIDAD', 'CREAR')}
        puedeEditar={puede('SEGURIDAD', 'EDITAR')}
      />

      <section aria-labelledby="titulo-permisos" className="flex flex-col gap-3">
        <h3 id="titulo-permisos" className="text-lg font-semibold">
          Permisos por rol
        </h3>
        <div className="flex flex-col gap-1">
          <Label htmlFor="rol-elegido">Rol</Label>
          <select
            id="rol-elegido"
            className="border-input h-9 max-w-xs rounded-md border bg-transparent px-2 text-sm"
            value={rolId}
            onChange={(e) => setElegido(e.target.value)}
          >
            {roles.data.map((r) => (
              <option key={r.id} value={r.id}>
                {r.codigo} · {r.nombre}
              </option>
            ))}
          </select>
        </div>
        {rolId && <EditorPermisos key={rolId} rolId={rolId} puedeConfigurar={puedeConfigurar} />}
      </section>

      <section aria-labelledby="titulo-asignacion" className="flex flex-col gap-3">
        <h3 id="titulo-asignacion" className="text-lg font-semibold">
          Roles de los usuarios
        </h3>
        <AsignacionRoles roles={roles.data} puedeConfigurar={puedeConfigurar} />
      </section>
    </div>
  );
}
