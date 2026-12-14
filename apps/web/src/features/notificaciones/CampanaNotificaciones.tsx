import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  conteoNoLeidas,
  listarNotificaciones,
  marcarLeida,
  marcarTodasLeidas,
  type Notificacion,
} from '@/lib/consulta-api';

const TEXTO: Record<string, string> = {
  ASIGNADO: 'Se le asignó el documento',
  POR_VENCER: 'Está por vencer el plazo de',
  VENCIDO: 'Venció el plazo de',
  DEVUELTO: 'Se devolvió el documento',
  FINALIZADO: 'Finalizó el documento',
  RECHAZADO: 'Se rechazó el documento',
  ANULADO: 'Se anuló el documento',
  SELLO_BITACORA: 'Se generó un sello de la bitácora',
  CONFIG_FLUJO: 'Hay que revisar la configuración del flujo',
};

const descripcion = (n: Notificacion) =>
  `${TEXTO[n.tipo] ?? n.tipo}${n.documento ? ` ${n.documento.numero}` : ''}${
    n.configuracion
      ? ` (${n.configuracion.tipoDocumento}, etapa ${n.configuracion.etapa.orden})`
      : ''
  }`;

/** Campana con el conteo de avisos sin leer y su lista (docs/05 §5.15; BR-48). */
export function CampanaNotificaciones() {
  const cliente = useQueryClient();
  const [abierta, setAbierta] = useState(false);
  const conteo = useQuery({
    queryKey: ['notificaciones', 'conteo'],
    queryFn: conteoNoLeidas,
    refetchInterval: 60_000,
  });
  const lista = useQuery({
    queryKey: ['notificaciones', 'lista'],
    queryFn: () => listarNotificaciones(false),
    enabled: abierta,
  });
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['notificaciones'] });
  const leer = useMutation({ mutationFn: marcarLeida, onSuccess: refrescar });
  const leerTodas = useMutation({ mutationFn: marcarTodasLeidas, onSuccess: refrescar });
  const total = conteo.data?.total ?? 0;

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        aria-expanded={abierta}
        aria-label={`Notificaciones, ${total} sin leer`}
        onClick={() => setAbierta(!abierta)}
      >
        Avisos{total > 0 ? ` (${total})` : ''}
      </Button>
      {abierta && (
        <section aria-label="Notificaciones" className="flex flex-col gap-2 rounded-md border p-3">
          {lista.isError && (
            <p role="alert" className="text-destructive text-sm">
              {lista.error.message}
            </p>
          )}
          {lista.data?.length === 0 && (
            <p className="text-muted-foreground text-sm">No tiene avisos.</p>
          )}
          <ul className="flex flex-col gap-1">
            {lista.data?.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-2 text-sm">
                <span className={n.leida ? 'text-muted-foreground' : 'font-medium'}>
                  {descripcion(n)}
                </span>
                {!n.leida && (
                  <Button
                    variant="outline"
                    aria-label={`Marcar como leída: ${descripcion(n)}`}
                    onClick={() => leer.mutate(n.id)}
                  >
                    Leída
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {total > 0 && (
            <Button variant="outline" onClick={() => leerTodas.mutate()}>
              Marcar todas como leídas
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
