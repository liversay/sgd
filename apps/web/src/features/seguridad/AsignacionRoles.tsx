import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAccion } from '@/components/acciones';
import { Button } from '@/components/ui/button';
import { Casilla } from '@/components/ui/campo';
import { EstadoCarga, EstadoError, EstadoVacio } from '@/components/ui/estados';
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
  if (usuarios.isPending) return <EstadoCarga texto="Cargando usuarios…" />;
  if (usuarios.isError) return <EstadoError mensaje="No se pudieron cargar los usuarios." />;
  if (usuarios.data.length === 0) return <EstadoVacio texto="Todavía no hay usuarios." />;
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
  const guardar = useAccion({
    fn: () => asignarRoles(usuario.id, [...elegidos]),
    confirmacion: () => ({
      titulo: `¿Guardar los roles de ${usuario.nombreCompleto}?`,
      mensaje: 'Sus permisos cambian de inmediato.',
      confirmar: 'Guardar roles',
    }),
    exito: () => `Se guardaron los roles de ${usuario.nombreCompleto}.`,
    alExito: async () => {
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
    <li className="border-border border-b pb-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="text-base font-semibold">
          {usuario.nombreCompleto}
          {!usuario.activo && ' (inactivo)'}
        </legend>
        <div className="flex flex-wrap items-center gap-6">
          {visibles.map((r) => (
            <Casilla
              key={r.id}
              checked={elegidos.has(r.id)}
              disabled={!puedeConfigurar}
              onChange={() => alternar(r.id)}
              etiqueta={
                <>
                  {r.codigo} <span className="sr-only">de {usuario.nombreCompleto}</span>
                </>
              }
            />
          ))}
        </div>
        {puedeConfigurar && (
          <Button
            variant="secondary"
            className="self-start"
            disabled={!modificado || guardar.pendiente}
            onClick={() => void guardar.pedir(undefined)}
          >
            Guardar roles <span className="sr-only">de {usuario.nombreCompleto}</span>
          </Button>
        )}
      </fieldset>
    </li>
  );
}
