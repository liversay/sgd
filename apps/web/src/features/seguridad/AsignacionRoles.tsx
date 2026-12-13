import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { asignarRoles, listarUsuarios, type Rol, type UsuarioListado } from '@/lib/seguridad-api';

/** Roles de cada usuario (`PUT /usuarios/:id/roles`). Solo lectura sin `SEGURIDAD · CONFIGURAR`. */
export function AsignacionRoles({
  roles,
  puedeConfigurar,
}: {
  roles: Rol[];
  puedeConfigurar: boolean;
}) {
  const usuarios = useQuery({ queryKey: ['seguridad', 'usuarios'], queryFn: listarUsuarios });
  if (usuarios.isPending) return <p role="status">Cargando usuarios…</p>;
  if (usuarios.isError) {
    return (
      <p role="alert" className="text-destructive">
        No se pudieron cargar los usuarios.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-4">
      {usuarios.data.map((u) => (
        <FilaUsuario key={u.id} usuario={u} roles={roles} puedeConfigurar={puedeConfigurar} />
      ))}
    </ul>
  );
}

function FilaUsuario({
  usuario,
  roles,
  puedeConfigurar,
}: {
  usuario: UsuarioListado;
  roles: Rol[];
  puedeConfigurar: boolean;
}) {
  const cliente = useQueryClient();
  const [elegidos, setElegidos] = useState(new Set(usuario.rolIds));
  const guardar = useMutation({
    mutationFn: () => asignarRoles(usuario.id, [...elegidos]),
    onSuccess: async () => {
      await cliente.invalidateQueries({ queryKey: ['seguridad', 'usuarios'] });
      await cliente.invalidateQueries({ queryKey: ['sesion'] });
    },
  });
  const modificado =
    elegidos.size !== usuario.rolIds.length || usuario.rolIds.some((id) => !elegidos.has(id));
  const alternar = (id: string) => {
    const copia = new Set(elegidos);
    if (!copia.delete(id)) copia.add(id);
    setElegidos(copia);
  };
  // Un rol inactivo ya asignado se muestra, pero solo se puede quitar.
  const visibles = roles.filter((r) => r.activo || elegidos.has(r.id));

  return (
    <li>
      <fieldset className="flex flex-wrap items-center gap-3">
        <legend className="mb-1 font-medium">
          {usuario.nombreCompleto}
          {!usuario.activo && ' (inactivo)'}
        </legend>
        {visibles.map((r) => (
          <label key={r.id} className="flex items-center gap-1 text-sm">
            <input
              type="checkbox"
              checked={elegidos.has(r.id)}
              disabled={!puedeConfigurar}
              onChange={() => alternar(r.id)}
            />
            {r.codigo} <span className="sr-only">de {usuario.nombreCompleto}</span>
          </label>
        ))}
        {puedeConfigurar && (
          <Button
            variant="outline"
            disabled={!modificado || guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            Guardar roles <span className="sr-only">de {usuario.nombreCompleto}</span>
          </Button>
        )}
        {guardar.isError && (
          <span role="alert" className="text-destructive text-sm">
            {guardar.error.message}
          </span>
        )}
      </fieldset>
    </li>
  );
}
