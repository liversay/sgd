import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Puede, SinAcceso } from '@/features/autorizacion/Puede';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { listarTipos } from '@/lib/tipos-api';
import { DetalleTipo } from './DetalleTipo';
import { SeccionTipos } from './SeccionTipos';

/** Tipos de documento, subtipos y campos adicionales (docs/05 §5.10). */
export function PantallaTipos() {
  return (
    <Puede modulo="TIPOS_CAMPOS" accion="VER" si={<SinAcceso />}>
      <Contenido />
    </Puede>
  );
}

function Contenido() {
  const puede = usePermiso();
  const tipos = useQuery({ queryKey: ['tipos'], queryFn: listarTipos });
  const [elegidoId, setElegidoId] = useState('');

  if (tipos.isPending) return <p role="status">Cargando tipos…</p>;
  if (tipos.isError) {
    return (
      <p role="alert" className="text-destructive">
        No se pudieron cargar los tipos.
      </p>
    );
  }
  const elegido = tipos.data.find((t) => t.id === elegidoId);

  return (
    <div className="flex flex-col gap-8">
      <h2 className="text-xl font-semibold">Tipos y campos</h2>
      <SeccionTipos
        tipos={tipos.data}
        elegidoId={elegidoId}
        alElegir={setElegidoId}
        puedeCrear={(categoria) => puede('TIPOS_CAMPOS', 'CREAR', categoria)}
        puedeEditar={puede('TIPOS_CAMPOS', 'EDITAR')}
      />
      {elegido && (
        <DetalleTipo
          key={elegido.id}
          tipo={elegido}
          puedeCrear={puede('TIPOS_CAMPOS', 'CREAR', elegido.categoria)}
          puedeEditar={puede('TIPOS_CAMPOS', 'EDITAR', elegido.categoria)}
        />
      )}
    </div>
  );
}
