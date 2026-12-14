import type { ReactNode } from 'react';
import { ZonaAvisos } from '@/components/interfaz';
import { Cabecera, Lateral, MarcoPublico } from '@/components/marco';
import { EstadoCarga, EstadoError } from '@/components/ui/estados';
import { CampanaNotificaciones } from '@/features/notificaciones/CampanaNotificaciones';
import { BotonCerrarSesion } from './BotonCerrarSesion';
import { PantallaCambioContrasena } from './PantallaCambioContrasena';
import { PantallaLogin } from './PantallaLogin';
import { useInactividad } from './useInactividad';
import { useCerrarSesion, useSesion } from './useSesion';

const MINUTOS_DE_INACTIVIDAD = 30;

/** Muestra `children` solo con sesión; sin ella, la pantalla de inicio de sesión. */
export function GuardiaSesion({
  children,
  navegacion,
}: {
  children: ReactNode;
  /** La navegación principal, que va entre la cabecera y el contenido. */
  navegacion?: ReactNode;
}) {
  const { data, isPending, refetch } = useSesion();

  // Con datos manda el último que se supo: un fallo de red al revalidar no expulsa a nadie.
  // `key`: si cambia la persona, el contenido se monta de nuevo y no conserva nada de la anterior.
  if (data) {
    return (
      <SesionIniciada
        key={data.id}
        debeCambiarContrasena={data.debeCambiarContrasena}
        nombre={data.nombreCompleto}
        oficina={data.area?.nombre ?? null}
        navegacion={navegacion}
      >
        {children}
      </SesionIniciada>
    );
  }
  if (data === null) {
    return (
      <MarcoPublico>
        <div className="flex flex-col gap-6">
          <ZonaAvisos />
          <PantallaLogin />
        </div>
      </MarcoPublico>
    );
  }
  if (isPending) {
    return (
      <MarcoPublico>
        <EstadoCarga texto="Comprobando la sesión…" />
      </MarcoPublico>
    );
  }
  return (
    <MarcoPublico>
      <div className="max-w-xl">
        <EstadoError
          mensaje="No se pudo comprobar la sesión. Revise la conexión."
          alReintentar={() => void refetch()}
        />
      </div>
    </MarcoPublico>
  );
}

function SesionIniciada({
  children,
  debeCambiarContrasena,
  nombre,
  oficina,
  navegacion,
}: {
  children: ReactNode;
  debeCambiarContrasena: boolean;
  nombre: string;
  oficina: string | null;
  navegacion: ReactNode;
}) {
  const { mutate, isPending, isError } = useCerrarSesion();
  const cerrar = () => mutate();
  const vencida = useInactividad(MINUTOS_DE_INACTIVIDAD, cerrar);

  // Venció el plazo: nada protegido a la vista, aunque el servidor aún no haya cerrado la sesión.
  // Tampoco el formulario, porque la cookie sigue valiendo.
  if (vencida) {
    return (
      <MarcoPublico>
        {!isError ? (
          <EstadoCarga texto="Cerrando la sesión por inactividad…" />
        ) : (
          <div className="flex max-w-xl flex-col gap-3">
            <EstadoError
              mensaje="La sesión venció por inactividad, pero no se pudo cerrar. Revise la conexión."
              alReintentar={cerrar}
            />
          </div>
        )}
      </MarcoPublico>
    );
  }

  const iniciales = nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
  return (
    <div className="flex min-h-svh flex-col lg:flex-row">
      <a
        href="#contenido"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('contenido')?.focus();
        }}
        className="bg-card sr-only z-50 rounded-md p-3 font-semibold shadow-md focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Saltar al contenido
      </a>
      {!debeCambiarContrasena && navegacion && <Lateral>{navegacion}</Lateral>}
      <div className="flex min-w-0 flex-1 flex-col">
        <Cabecera>
          {!debeCambiarContrasena && <CampanaNotificaciones />}
          <div className="border-border flex items-center gap-3 border-l pl-3">
            <span
              aria-hidden="true"
              className="bg-primary-suave text-primary grid size-9 place-items-center rounded-full text-xs font-semibold"
            >
              {iniciales}
            </span>
            <p className="text-sm leading-tight">
              <span className="font-semibold">{nombre}</span>
              {oficina && <span className="text-muted-foreground block text-xs">{oficina}</span>}
            </p>
          </div>
          <BotonCerrarSesion alCerrar={cerrar} pendiente={isPending} />
        </Cabecera>
        <main
          id="contenido"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-6 px-6 py-8 outline-none lg:px-10"
        >
          <ZonaAvisos />
          {isError && (
            <p
              role="alert"
              className="bg-destructive-suave text-destructive rounded-md px-3 py-2 font-medium"
            >
              No se pudo cerrar la sesión. Inténtelo de nuevo.
            </p>
          )}
          {debeCambiarContrasena ? <PantallaCambioContrasena /> : children}
        </main>
      </div>
    </div>
  );
}
