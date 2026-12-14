import { useQuery } from '@tanstack/react-query';
import { CircleAlert, Clock, FilePlus2, Inbox, Undo2 } from 'lucide-react';
import { Pagina } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TarjetaResumen } from '@/components/ui/paneles';
import { EstadoCarga } from '@/components/ui/estados';
import { EstadoSistema } from '@/features/salud/EstadoSistema';
import { useSesion } from '@/features/autenticacion/useSesion';
import { SEMAFORO, fecha } from '@/lib/formato';
import { listarBandeja, resumenDeBandejas, type ElementoBandeja } from '@/lib/tramitacion-api';
import type { DefSeccion } from './secciones';

/** Inicio: qué se puede hacer, qué espera una acción y si el sistema responde. */
export function PantallaInicio({
  secciones,
  verBandeja,
}: {
  secciones: DefSeccion[];
  verBandeja: boolean;
}) {
  const { data: perfil } = useSesion();
  const resumen = useQuery({
    queryKey: ['bandejas', 'resumen'],
    queryFn: resumenDeBandejas,
    enabled: verBandeja,
    retry: false,
  });
  const urgentes = useQuery({
    queryKey: ['bandejas', 'urgentes'],
    queryFn: async () => {
      const [a, v] = await Promise.all([
        listarBandeja('ADMINISTRATIVO', 'propia').catch(() => [] as ElementoBandeja[]),
        listarBandeja('VALOR', 'propia').catch(() => [] as ElementoBandeja[]),
      ]);
      return [...a, ...v]
        .filter((e) => e.oficinaVenceEn)
        .sort((x, y) => x.oficinaVenceEn!.localeCompare(y.oficinaVenceEn!))
        .slice(0, 5);
    },
    enabled: verBandeja,
    retry: false,
  });
  const puedeRegistrar = secciones.some((x) => x.id === 'registro');
  const partes = Object.values(resumen.data ?? {});
  const suma = (f: (r: NonNullable<(typeof partes)[number]>) => number) =>
    partes.reduce((n, r) => n + (r ? f(r) : 0), 0);

  const porVencer = suma((r) => r.porSemaforo.POR_VENCER);
  const vencidos = suma((r) => r.porSemaforo.VENCIDO);
  const devueltos = suma((r) => r.devueltos);

  return (
    <Pagina
      titulo={perfil ? `Hola, ${perfil.nombreCompleto.split(' ')[0]}` : 'Inicio'}
      descripcion="Su trabajo pendiente y lo más urgente."
      acciones={
        puedeRegistrar && (
          <Button onClick={() => (window.location.hash = '#/registro')}>
            <FilePlus2 aria-hidden="true" /> Registrar un documento
          </Button>
        )
      }
    >
      {verBandeja && (
        <section aria-labelledby="titulo-pendientes" className="flex flex-col gap-3">
          <h2 id="titulo-pendientes" className="text-lg">
            Su trabajo pendiente
          </h2>
          {resumen.isPending && <EstadoCarga texto="Cargando su resumen…" />}
          {resumen.isError && (
            <p className="text-muted-foreground">No se pudo cargar el resumen de la bandeja.</p>
          )}
          {resumen.data && (
            <dl className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4">
              <TarjetaResumen
                etiqueta="Pendientes"
                icono={<Inbox />}
                valor={suma((r) => r.total)}
                nota="Administrativos y de valor"
                enlace={{ href: '#/bandeja', texto: 'Abrir la bandeja' }}
              />
              <TarjetaResumen
                etiqueta="Por vencer"
                icono={<Clock />}
                valor={porVencer}
                tono={porVencer > 0 ? 'aviso' : 'normal'}
                enlace={porVencer > 0 ? { href: '#/bandeja', texto: 'Ver cuáles' } : undefined}
              />
              <TarjetaResumen
                etiqueta="Vencidos"
                icono={<CircleAlert />}
                valor={vencidos}
                tono={vencidos > 0 ? 'critico' : 'normal'}
                enlace={vencidos > 0 ? { href: '#/bandeja', texto: 'Atender ahora' } : undefined}
              />
              <TarjetaResumen
                etiqueta="Devueltos"
                icono={<Undo2 />}
                valor={devueltos}
                nota="A su oficina, para corregir"
                enlace={devueltos > 0 ? { href: '#/bandeja', texto: 'Corregirlos' } : undefined}
              />
            </dl>
          )}
        </section>
      )}

      {verBandeja && urgentes.data && urgentes.data.length > 0 && (
        <section aria-labelledby="titulo-urgente" className="flex flex-col gap-3">
          <h2 id="titulo-urgente" className="text-lg">
            Lo que vence primero
          </h2>
          <ul className="tarjeta flex flex-col">
            {urgentes.data.map((e) => (
              <li key={e.id} className="border-border border-b last:border-b-0">
                <a
                  href="#/bandeja"
                  className="hover:bg-muted text-foreground flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3 no-underline"
                >
                  <span className="w-44 font-semibold whitespace-nowrap tabular-nums">
                    {e.numero}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{e.asunto ?? e.tipo.nombre}</span>
                  {e.semaforo && (
                    <Badge variant={SEMAFORO[e.semaforo]!.variante}>
                      {SEMAFORO[e.semaforo]!.texto}
                    </Badge>
                  )}
                  <span className="text-muted-foreground w-24 text-right text-sm tabular-nums">
                    {fecha(e.oficinaVenceEn)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {secciones.length === 0 && (
        <p className="text-muted-foreground">
          Su usuario todavía no tiene permisos. Pida al administrador que le asigne un rol.
        </p>
      )}

      <section aria-labelledby="titulo-estado" className="flex flex-col gap-2">
        <h2 id="titulo-estado" className="text-lg">
          Estado del sistema
        </h2>
        <div>
          <EstadoSistema />
        </div>
      </section>
    </Pagina>
  );
}
