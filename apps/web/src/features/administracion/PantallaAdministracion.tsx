import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pagina } from '@/components/marco';
import { EstadoCarga, EstadoError } from '@/components/ui/estados';
import { Pestanas } from '@/components/ui/navegacion';
import { SinAcceso } from '@/features/autorizacion/Puede';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { listarUsuariosAdmin } from '@/lib/administracion-api';
import { irAInicio } from '@/lib/formato';
import { listarRoles } from '@/lib/seguridad-api';
import { SeccionFeriados } from './SeccionFeriados';
import { SeccionMotivos } from './SeccionMotivos';
import { SeccionOficinas } from './SeccionOficinas';
import { SeccionParametros } from './SeccionParametros';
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
  const verAdmin = puede('ADMINISTRACION', 'VER');
  const verUsuarios = puede('SEGURIDAD', 'VER');
  const pestanas = [
    ...(verAdmin ? [{ id: 'oficinas', etiqueta: 'Oficinas' }] : []),
    ...(verUsuarios ? [{ id: 'usuarios', etiqueta: 'Usuarios' }] : []),
    ...(verAdmin
      ? [
          { id: 'terceros', etiqueta: 'Terceros' },
          { id: 'feriados', etiqueta: 'Feriados' },
          { id: 'motivos', etiqueta: 'Motivos' },
          { id: 'parametros', etiqueta: 'Parámetros' },
        ]
      : []),
  ];
  const [elegida, setElegida] = useState<string | null>(null);
  const activa = pestanas.some((p) => p.id === elegida) ? elegida! : pestanas[0]!.id;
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
    <Pagina
      titulo="Administración"
      descripcion="Catálogos y parámetros que usa todo el sistema."
      migas={[{ texto: 'Inicio', alIr: irAInicio }, { texto: 'Administración' }]}
    >
      <Pestanas
        etiqueta="Secciones de administración"
        pestanas={pestanas}
        activa={activa}
        alCambiar={setElegida}
      >
        {activa === 'oficinas' ? (
          <SeccionOficinas
            usuarios={usuarios.data ?? []}
            puedeCrear={puede('ADMINISTRACION', 'CREAR') && verUsuarios}
            puedeEditar={puede('ADMINISTRACION', 'EDITAR')}
          />
        ) : activa === 'usuarios' ? (
          usuarios.isError || roles.isError ? (
            <EstadoError mensaje="No se pudieron cargar los usuarios." />
          ) : usuarios.data && roles.data ? (
            <SeccionUsuarios
              usuarios={usuarios.data}
              roles={roles.data}
              puedeCrear={puede('SEGURIDAD', 'CREAR')}
              puedeEditar={puede('SEGURIDAD', 'EDITAR')}
            />
          ) : (
            <EstadoCarga texto="Cargando usuarios…" />
          )
        ) : activa === 'terceros' ? (
          <SeccionTerceros
            puedeCrear={puede('ADMINISTRACION', 'CREAR', 'VALOR')}
            puedeEditar={puede('ADMINISTRACION', 'EDITAR')}
          />
        ) : activa === 'feriados' ? (
          <SeccionFeriados
            puedeCrear={puede('ADMINISTRACION', 'CREAR')}
            puedeEditar={puede('ADMINISTRACION', 'EDITAR')}
          />
        ) : activa === 'motivos' ? (
          <SeccionMotivos
            puedeCrear={puede('ADMINISTRACION', 'CREAR')}
            puedeEditar={puede('ADMINISTRACION', 'EDITAR')}
          />
        ) : (
          <SeccionParametros puedeConfigurar={puede('ADMINISTRACION', 'CONFIGURAR')} />
        )}
      </Pestanas>
    </Pagina>
  );
}
