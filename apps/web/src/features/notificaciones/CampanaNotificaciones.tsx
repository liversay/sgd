import { Bell } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { EstadosConsulta } from '@/components/ui/estados';
import { useInterfaz } from '@/components/interfaz';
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

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-PA', {
    timeZone: 'America/Panama',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/** Avisos de la cabecera: el conteo de no leídos y, al abrirlo, la lista (docs/05 §5.15; BR-48). */
export function CampanaNotificaciones() {
  const cliente = useQueryClient();
  const { avisar } = useInterfaz();
  const [abierta, setAbierta] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const conteo = useQuery({
    queryKey: ['notificaciones', 'conteo'],
    queryFn: conteoNoLeidas,
    refetchInterval: 60_000,
    retry: false,
  });
  const lista = useQuery({
    queryKey: ['notificaciones', 'lista'],
    queryFn: () => listarNotificaciones(false),
    enabled: abierta,
    retry: false,
  });
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['notificaciones'] });
  const leer = useMutation({
    mutationFn: marcarLeida,
    onSuccess: refrescar,
    onError: (e) => avisar('error', e.message),
  });
  const leerTodas = useMutation({
    mutationFn: marcarTodasLeidas,
    onSuccess: async () => {
      await refrescar();
      avisar('exito', 'Todos sus avisos quedaron marcados como leídos.');
    },
    onError: (e) => avisar('error', e.message),
  });
  const total = conteo.data?.total ?? 0;

  // El panel se cierra con Escape y al hacer clic fuera, y devuelve el foco al botón.
  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierta(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierta(false);
        raiz.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierta]);

  return (
    <div ref={raiz} className="relative">
      <Button
        variant="secondary"
        tamano="compacto"
        className="relative"
        aria-expanded={abierta}
        aria-describedby={total > 0 ? 'avisos-sin-leer' : undefined}
        onClick={() => setAbierta(!abierta)}
      >
        <Bell aria-hidden="true" />
        Avisos
      </Button>
      {/* El nombre del botón es su texto visible, «Avisos» (WCAG 2.5.3); el conteo va como
          descripción y la insignia solo lo muestra. */}
      {total > 0 && (
        <>
          <span id="avisos-sin-leer" className="sr-only">
            {total === 1 ? '1 sin leer' : `${total} sin leer`}
          </span>
          <span
            aria-hidden="true"
            className="bg-destructive pointer-events-none absolute -top-2 -right-2 grid min-w-5 place-items-center rounded-full px-1 text-xs font-bold text-white"
          >
            {total > 99 ? '99+' : total}
          </span>
        </>
      )}
      {abierta && (
        <section
          aria-label="Notificaciones"
          className="tarjeta entrar absolute right-0 z-40 mt-2 flex max-h-[28rem] w-[26rem] max-w-[90vw] flex-col gap-3 overflow-y-auto p-4 shadow-md"
        >
          {total > 0 && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">
                {total === 1 ? '1 aviso sin leer' : `${total} avisos sin leer`}
              </p>
              <Button
                variant="secondary"
                tamano="compacto"
                disabled={leerTodas.isPending}
                onClick={() => leerTodas.mutate()}
              >
                Marcar todas como leídas
              </Button>
            </div>
          )}
          <EstadosConsulta
            consulta={lista}
            textoCarga="Cargando sus avisos…"
            textoVacio="No tiene avisos."
          >
            {(avisos) => (
              <ul className="flex flex-col">
                {avisos.map((n) => (
                  <li
                    key={n.id}
                    className="border-border flex items-start justify-between gap-3 border-b py-2 last:border-b-0"
                  >
                    <span className={n.leida ? 'text-muted-foreground' : 'font-semibold'}>
                      {descripcion(n)}
                      <span className="text-muted-foreground block text-sm font-normal">
                        {fecha(n.creadaEn)}
                      </span>
                    </span>
                    {!n.leida && (
                      <Button
                        variant="secondary"
                        tamano="compacto"
                        aria-label={`Marcar como leída: ${descripcion(n)}`}
                        disabled={leer.isPending}
                        onClick={() => leer.mutate(n.id)}
                      >
                        Leída
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </EstadosConsulta>
        </section>
      )}
    </div>
  );
}
