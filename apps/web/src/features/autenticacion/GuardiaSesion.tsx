import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { BotonCerrarSesion } from './BotonCerrarSesion';
import { PantallaLogin } from './PantallaLogin';
import { useInactividad } from './useInactividad';
import { useCerrarSesion, useSesion } from './useSesion';

const MINUTOS_DE_INACTIVIDAD = 30;

/** Muestra `children` solo con sesión; sin ella, la pantalla de inicio de sesión. */
export function GuardiaSesion({ children }: { children: ReactNode }) {
  const { data, isPending, refetch } = useSesion();

  // Con datos manda el último que se supo: un fallo de red al revalidar no expulsa a nadie.
  if (data) return <SesionIniciada>{children}</SesionIniciada>;
  if (data === null) return <PantallaLogin />;
  if (isPending) return <p role="status">Comprobando la sesión…</p>;
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-destructive">
        No se pudo comprobar la sesión. Revise la conexión.
      </p>
      <Button variant="outline" onClick={() => void refetch()}>
        Reintentar
      </Button>
    </div>
  );
}

function SesionIniciada({ children }: { children: ReactNode }) {
  const { mutate, isPending, isError } = useCerrarSesion();
  const cerrar = () => mutate();
  useInactividad(MINUTOS_DE_INACTIVIDAD, cerrar);

  return (
    <>
      {children}
      {isError && (
        <p role="alert" className="text-destructive text-sm">
          No se pudo cerrar la sesión. Inténtelo de nuevo.
        </p>
      )}
      <BotonCerrarSesion alCerrar={cerrar} pendiente={isPending} />
    </>
  );
}
