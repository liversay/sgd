import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAccion } from '@/components/acciones';
import { Button } from '@/components/ui/button';
import { Campo, Casilla } from '@/components/ui/campo';
import { Input } from '@/components/ui/input';
import { EstadoCarga, EstadoError, EstadoVacio } from '@/components/ui/estados';
import { cn } from '@/lib/utils';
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
    <MaestroDetalle usuarios={usuarios.data} roles={roles} puedeConfigurar={puedeConfigurar} />
  );
}

/** Los usuarios a la izquierda y, a la derecha, los roles de quien se elige, con un solo guardado. */
function MaestroDetalle({
  usuarios,
  roles,
  puedeConfigurar,
}: {
  usuarios: UsuarioListado[];
  roles: Rol[];
  puedeConfigurar: boolean;
}) {
  const [elegido, setElegido] = useState(usuarios[0]!.id);
  const [buscado, setBuscado] = useState('');
  // Sin tildes ni mayúsculas: «jose» encuentra a «José».
  const normal = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const visibles = usuarios.filter((u) =>
    normal(u.nombreCompleto).includes(normal(buscado.trim())),
  );
  // Si la búsqueda deja fuera a quien estaba elegido, el panel sigue a la lista.
  const actual = visibles.find((u) => u.id === elegido) ?? visibles[0];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-3">
        <Campo id="buscar-usuario" etiqueta="Buscar usuario por nombre">
          {(p) => (
            <Input
              {...p}
              type="search"
              placeholder="Escriba un nombre"
              value={buscado}
              onChange={(e) => setBuscado(e.target.value)}
            />
          )}
        </Campo>
        <nav aria-label="Usuarios" className="tarjeta max-h-[28rem] overflow-y-auto p-1.5">
          {visibles.length === 0 && (
            <p className="text-muted-foreground px-3 py-2 text-sm">Ningún usuario coincide.</p>
          )}
          <ul className="flex flex-col gap-0.5">
            {visibles.map((u) => {
              const activo = u.id === actual?.id;
              return (
                <li key={u.id}>
                  <button
                    type="button"
                    aria-current={activo ? 'true' : undefined}
                    onClick={() => setElegido(u.id)}
                    className={cn(
                      'flex w-full cursor-pointer flex-col rounded-md px-3 py-2 text-left transition-colors',
                      activo ? 'bg-primary-suave text-primary' : 'hover:bg-muted',
                    )}
                  >
                    <span className="text-sm font-medium">
                      {u.nombreCompleto}
                      {!u.activo && ' (inactivo)'}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {u.rolIds.length === 0
                        ? 'Sin roles'
                        : u.rolIds.length === 1
                          ? '1 rol'
                          : `${u.rolIds.length} roles`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      {actual && (
        <FilaUsuario
          key={actual.id}
          usuario={actual}
          roles={roles}
          puedeConfigurar={puedeConfigurar}
        />
      )}
    </div>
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
    fn: () => asignarRoles(usuario.id, [...elegidos], usuario.actualizadoEn),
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
    <div className="tarjeta p-5">
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-base font-semibold">
          Roles de {usuario.nombreCompleto}
          {!usuario.activo && ' (inactivo)'}
        </legend>
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {visibles.map((r) => (
            <Casilla
              key={r.id}
              checked={elegidos.has(r.id)}
              disabled={!puedeConfigurar}
              onChange={() => alternar(r.id)}
              etiqueta={
                <>
                  {r.nombre} <span className="text-muted-foreground text-xs">({r.codigo})</span>
                  <span className="sr-only"> de {usuario.nombreCompleto}</span>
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
    </div>
  );
}
