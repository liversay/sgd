import { useQuery } from '@tanstack/react-query';
import { Pagina } from '@/components/marco';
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

  return (
    <Pagina
      titulo="Inicio"
      descripcion={
        perfil ? `Hola, ${perfil.nombreCompleto}. Esto es lo que puede hacer hoy.` : undefined
      }
    >
      {verBandeja && (
        <section aria-labelledby="titulo-pendientes" className="flex flex-col gap-3">
          <h2 id="titulo-pendientes" className="text-2xl">
            Su trabajo pendiente
          </h2>
          {resumen.isPending && <EstadoCarga texto="Cargando su resumen…" />}
          {resumen.isError && (
            <p className="text-muted-foreground">No se pudo cargar el resumen de la bandeja.</p>
          )}
          {resumen.data && (
            <dl className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4">
              <TarjetaResumen etiqueta="Pendientes" valor={suma((r) => r.total)} />
              <TarjetaResumen etiqueta="Por vencer" valor={suma((r) => r.porSemaforo.POR_VENCER)} />
              <TarjetaResumen etiqueta="Vencidos" valor={suma((r) => r.porSemaforo.VENCIDO)} />
              <TarjetaResumen etiqueta="Devueltos a su oficina" valor={suma((r) => r.devueltos)} />
            </dl>
          )}
        </section>
      )}

      <section aria-labelledby="titulo-secciones" className="flex flex-col gap-3">
        <h2 id="titulo-secciones" className="text-2xl">
          Qué puede hacer
        </h2>
        {secciones.length === 0 ? (
          <p className="text-muted-foreground">
            Su usuario todavía no tiene permisos. Pida al administrador que le asigne un rol.
          </p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
            {secciones.map((s) => (
              <li key={s.id} className="border-border flex flex-col gap-1 border-t-4 pt-3">
                <a href={`#/${s.id}`} className="text-xl font-bold">
                  {s.etiqueta}
                </a>
                <p className="text-muted-foreground">{s.descripcion}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="titulo-estado" className="flex flex-col gap-2">
        <h2 id="titulo-estado" className="text-2xl">
          Estado del sistema
        </h2>
        <div>
          <EstadoSistema />
        </div>
      </section>
    </Pagina>
  );
}
