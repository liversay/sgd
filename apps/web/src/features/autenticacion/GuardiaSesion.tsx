import type { ReactNode } from 'react';
import { ZonaAvisos } from '@/components/interfaz';
import { Cabecera, MarcoPublico, Pie } from '@/components/marco';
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

  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#contenido"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('contenido')?.focus();
        }}
        className="bg-ring text-foreground sr-only z-50 p-3 font-bold focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Saltar al contenido
      </a>
      <Cabecera>
        <p className="text-base leading-tight">
          <span className="font-bold">{nombre}</span>
          {oficina && <span className="block text-sm text-white/80">Oficina: {oficina}</span>}
        </p>
        {!debeCambiarContrasena && <CampanaNotificaciones />}
        <BotonCerrarSesion alCerrar={cerrar} pendiente={isPending} />
      </Cabecera>
      {!debeCambiarContrasena && navegacion}
      <main
        id="contenido"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 px-5 py-8 outline-none"
      >
        <ZonaAvisos />
        {isError && (
          <p role="alert" className="border-destructive border-l-[5px] pl-3 font-bold">
            No se pudo cerrar la sesión. Inténtelo de nuevo.
          </p>
        )}
        {debeCambiarContrasena ? <PantallaCambioContrasena /> : children}
      </main>
      <Pie />
    </div>
  );
}
