import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pagina, Seccion2 } from '@/components/marco';
import { Pestanas } from '@/components/ui/navegacion';
import { Campo } from '@/components/ui/campo';
import { EstadoCarga, EstadoError } from '@/components/ui/estados';
import { Select } from '@/components/ui/input';
import { listarRoles } from '@/lib/seguridad-api';
import { irAInicio } from '@/lib/formato';
import { Puede, SinAcceso } from '@/features/autorizacion/Puede';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { AsignacionRoles } from './AsignacionRoles';
import { EditorPermisos } from './EditorPermisos';
import { NuevoRol, SeccionRoles } from './SeccionRoles';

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
  const [apartado, setApartado] = useState('roles');
  const puedeConfigurar = puede('SEGURIDAD', 'CONFIGURAR');
  const rolId = elegido || roles.data?.[0]?.id;
  const rolElegido = roles.data?.find((r) => r.id === rolId);

  return (
    <Pagina
      titulo="Seguridad"
      descripcion="Los roles reúnen permisos y se asignan a los usuarios. Lo que no se permite, se niega."
      migas={[{ texto: 'Inicio', alIr: irAInicio }, { texto: 'Seguridad' }]}
    >
      {roles.isPending && <EstadoCarga texto="Cargando roles…" />}
      {roles.isError && (
        <EstadoError
          mensaje="No se pudieron cargar los roles."
          alReintentar={() => void roles.refetch()}
        />
      )}
      {roles.data && (
        <Pestanas
          etiqueta="Apartados de seguridad"
          pestanas={[
            { id: 'roles', etiqueta: 'Roles' },
            ...(puede('SEGURIDAD', 'CREAR') ? [{ id: 'nuevo', etiqueta: 'Nuevo rol' }] : []),
            { id: 'permisos', etiqueta: 'Permisos por rol' },
            { id: 'usuarios', etiqueta: 'Roles de los usuarios' },
          ]}
          activa={apartado}
          alCambiar={setApartado}
        >
          <div className="pt-5">
            {apartado === 'roles' && (
              <SeccionRoles roles={roles.data} puedeEditar={puede('SEGURIDAD', 'EDITAR')} />
            )}
            {apartado === 'nuevo' && <NuevoRol />}
            {apartado === 'permisos' && (
              <Seccion2 id="titulo-permisos" titulo="Permisos por rol">
                <Campo id="rol-elegido" etiqueta="Rol" className="max-w-md">
                  {(p) => (
                    <Select {...p} value={rolId} onChange={(e) => setElegido(e.target.value)}>
                      {roles.data.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.codigo} · {r.nombre}
                        </option>
                      ))}
                    </Select>
                  )}
                </Campo>
                {rolElegido && (
                  <EditorPermisos
                    key={rolElegido.id}
                    rolId={rolElegido.id}
                    versionRol={rolElegido.actualizadoEn}
                    puedeConfigurar={puedeConfigurar}
                  />
                )}
              </Seccion2>
            )}
            {apartado === 'usuarios' && (
              <Seccion2 id="titulo-asignacion" titulo="Roles de los usuarios">
                <AsignacionRoles roles={roles.data} puedeConfigurar={puedeConfigurar} />
              </Seccion2>
            )}
          </div>
        </Pestanas>
      )}
    </Pagina>
  );
}
