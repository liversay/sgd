import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CircleAlert, Clock, Inbox, Undo2 } from 'lucide-react';
import { ICONOS, Pagina } from '@/components/marco';
import { TarjetaResumen } from '@/components/ui/paneles';
import { EstadoCarga } from '@/components/ui/estados';
import { EstadoSistema } from '@/features/salud/EstadoSistema';
import { useSesion } from '@/features/autenticacion/useSesion';
import { resumenDeBandejas } from '@/lib/tramitacion-api';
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
  const partes = Object.values(resumen.data ?? {});
  const suma = (f: (r: NonNullable<(typeof partes)[number]>) => number) =>
    partes.reduce((n, r) => n + (r ? f(r) : 0), 0);

  const porVencer = suma((r) => r.porSemaforo.POR_VENCER);
  const vencidos = suma((r) => r.porSemaforo.VENCIDO);

  return (
    <Pagina
      titulo={perfil ? `Hola, ${perfil.nombreCompleto.split(' ')[0]}` : 'Inicio'}
      descripcion="Su trabajo pendiente y lo que puede hacer en el sistema."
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
                enlace={{ href: '#/bandeja', texto: 'Abrir la bandeja' }}
              />
              <TarjetaResumen
                etiqueta="Por vencer"
                icono={<Clock />}
                valor={porVencer}
                tono={porVencer > 0 ? 'aviso' : 'normal'}
                enlace={{ href: '#/bandeja', texto: 'Ver cuáles' }}
              />
              <TarjetaResumen
                etiqueta="Vencidos"
                icono={<CircleAlert />}
                valor={vencidos}
                tono={vencidos > 0 ? 'critico' : 'normal'}
                enlace={{ href: '#/bandeja', texto: 'Atender ahora' }}
              />
              <TarjetaResumen
                etiqueta="Devueltos"
                icono={<Undo2 />}
                valor={suma((r) => r.devueltos)}
                nota="A su oficina, para corregir"
                enlace={{ href: '#/bandeja', texto: 'Corregirlos' }}
              />
            </dl>
          )}
        </section>
      )}

      <section aria-labelledby="titulo-secciones" className="flex flex-col gap-3">
        <h2 id="titulo-secciones" className="text-lg">
          Qué puede hacer
        </h2>
        {secciones.length === 0 ? (
          <p className="text-muted-foreground">
            Su usuario todavía no tiene permisos. Pida al administrador que le asigne un rol.
          </p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-3">
            {secciones.map((x) => {
              const Icono = ICONOS[x.id]!;
              return (
                <li key={x.id} className="flex">
                  <a
                    href={`#/${x.id}`}
                    className="tarjeta group text-foreground hover:border-primary/40 flex w-full items-start gap-3.5 p-4 no-underline transition-[border-color,box-shadow] hover:shadow-md"
                  >
                    <span
                      aria-hidden="true"
                      className="bg-primary-suave text-primary grid size-10 shrink-0 place-items-center rounded-lg"
                    >
                      <Icono className="size-5" />
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex items-center gap-1.5 font-semibold">
                        {x.etiqueta}
                        <ArrowRight
                          aria-hidden="true"
                          className="text-primary size-4 opacity-0 transition-[opacity,transform] group-hover:translate-x-0.5 group-hover:opacity-100"
                        />
                      </span>
                      <span className="text-muted-foreground text-sm">{x.descripcion}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>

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
