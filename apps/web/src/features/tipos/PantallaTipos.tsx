import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pagina } from '@/components/marco';
import { EstadoCarga, EstadoError } from '@/components/ui/estados';
import { Puede, SinAcceso } from '@/features/autorizacion/Puede';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { irAInicio } from '@/lib/formato';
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
  const elegido = tipos.data?.find((t) => t.id === elegidoId);

  return (
    <Pagina
      titulo="Tipos y campos"
      descripcion="Qué se registra en cada tipo de documento, qué campos pide y qué recorrido sigue."
      migas={[{ texto: 'Inicio', alIr: irAInicio }, { texto: 'Tipos y campos' }]}
    >
      {tipos.isPending && <EstadoCarga texto="Cargando tipos…" />}
      {tipos.isError && (
        <EstadoError
          mensaje="No se pudieron cargar los tipos."
          alReintentar={() => void tipos.refetch()}
        />
      )}
      {tipos.data && (
        <SeccionTipos
          tipos={tipos.data}
          elegidoId={elegidoId}
          alElegir={setElegidoId}
          puedeCrear={(categoria) => puede('TIPOS_CAMPOS', 'CREAR', categoria)}
          puedeEditar={puede('TIPOS_CAMPOS', 'EDITAR')}
        />
      )}
      {elegido && (
        <DetalleTipo
          key={elegido.id}
          tipo={elegido}
          puedeCrear={puede('TIPOS_CAMPOS', 'CREAR', elegido.categoria)}
          puedeEditar={puede('TIPOS_CAMPOS', 'EDITAR', elegido.categoria)}
          alCerrar={() => setElegidoId('')}
        />
      )}
    </Pagina>
  );
}
