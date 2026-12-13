import { useQuery } from '@tanstack/react-query';
import { Puede, SinAcceso } from '@/features/autorizacion/Puede';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { listarRoles } from '@/lib/seguridad-api';
import { listarUsuariosAdmin } from '@/lib/administracion-api';
import { SeccionFeriados } from './SeccionFeriados';
import { SeccionMotivos } from './SeccionMotivos';
import { SeccionParametros } from './SeccionParametros';
import { SeccionOficinas } from './SeccionOficinas';
import { SeccionTerceros } from './SeccionTerceros';
import { SeccionUsuarios } from './SeccionUsuarios';

/** Administración: oficinas, usuarios, terceros, feriados, motivos y parámetros (docs/05 §5.13 a §5.15). */
export function PantallaAdministracion() {
  const puede = usePermiso();
  const veAlgo = puede('ADMINISTRACION', 'VER') || puede('SEGURIDAD', 'VER');
  if (!veAlgo) return <SinAcceso />;
  return <Contenido />;
}

function Contenido() {
  const puede = usePermiso();
  const verUsuarios = puede('SEGURIDAD', 'VER');
  // Los usuarios y los roles alimentan los selectores de las oficinas y del alta.
  const usuarios = useQuery({
    queryKey: ['administracion', 'usuarios'],
    queryFn: listarUsuariosAdmin,
    enabled: verUsuarios,
  });
  const roles = useQuery({
    queryKey: ['seguridad', 'roles'],
    queryFn: listarRoles,
    enabled: verUsuarios,
  });

  return (
    <div className="flex flex-col gap-8">
      <h2 className="text-xl font-semibold">Administración</h2>
      <Puede modulo="ADMINISTRACION" accion="VER">
        <SeccionOficinas
          usuarios={usuarios.data ?? []}
          puedeCrear={puede('ADMINISTRACION', 'CREAR') && verUsuarios}
          puedeEditar={puede('ADMINISTRACION', 'EDITAR')}
        />
      </Puede>
      {verUsuarios &&
        (usuarios.isError || roles.isError ? (
          <p role="alert" className="text-destructive">
            No se pudieron cargar los usuarios.
          </p>
        ) : usuarios.data && roles.data ? (
          <SeccionUsuarios
            usuarios={usuarios.data}
            roles={roles.data}
            puedeCrear={puede('SEGURIDAD', 'CREAR')}
            puedeEditar={puede('SEGURIDAD', 'EDITAR')}
          />
        ) : (
          <p role="status">Cargando usuarios…</p>
        ))}
      <Puede modulo="ADMINISTRACION" accion="VER">
        <SeccionTerceros
          puedeCrear={puede('ADMINISTRACION', 'CREAR', 'VALOR')}
          puedeEditar={puede('ADMINISTRACION', 'EDITAR')}
        />
      </Puede>
      <Puede modulo="ADMINISTRACION" accion="VER">
        <SeccionFeriados
          puedeCrear={puede('ADMINISTRACION', 'CREAR')}
          puedeEditar={puede('ADMINISTRACION', 'EDITAR')}
        />
        <SeccionMotivos
          puedeCrear={puede('ADMINISTRACION', 'CREAR')}
          puedeEditar={puede('ADMINISTRACION', 'EDITAR')}
        />
        <SeccionParametros puedeConfigurar={puede('ADMINISTRACION', 'CONFIGURAR')} />
      </Puede>
    </div>
  );
}
