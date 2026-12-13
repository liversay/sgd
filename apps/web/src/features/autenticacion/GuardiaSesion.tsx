import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { BotonCerrarSesion } from './BotonCerrarSesion';
import { PantallaCambioContrasena } from './PantallaCambioContrasena';
import { PantallaLogin } from './PantallaLogin';
import { useInactividad } from './useInactividad';
import { useCerrarSesion, useSesion } from './useSesion';

const MINUTOS_DE_INACTIVIDAD = 30;

/** Muestra `children` solo con sesión; sin ella, la pantalla de inicio de sesión. */
export function GuardiaSesion({ children }: { children: ReactNode }) {
  const { data, isPending, refetch } = useSesion();

  // Con datos manda el último que se supo: un fallo de red al revalidar no expulsa a nadie.
  // `key`: si cambia la persona, el contenido se monta de nuevo y no conserva nada de la anterior.
  if (data) {
    return (
      <SesionIniciada key={data.id} debeCambiarContrasena={data.debeCambiarContrasena}>
        {children}
      </SesionIniciada>
    );
  }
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

function SesionIniciada({
  children,
  debeCambiarContrasena,
}: {
  children: ReactNode;
  debeCambiarContrasena: boolean;
}) {
  const { mutate, isPending, isError } = useCerrarSesion();
  const cerrar = () => mutate();
  const vencida = useInactividad(MINUTOS_DE_INACTIVIDAD, cerrar);

  // Venció el plazo: nada protegido a la vista, aunque el servidor aún no haya cerrado la sesión.
  // Tampoco el formulario, porque la cookie sigue valiendo.
  if (vencida) {
    if (!isError) return <p role="status">Cerrando la sesión por inactividad…</p>;
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-destructive">
          La sesión venció por inactividad, pero no se pudo cerrar. Revise la conexión.
        </p>
        <Button variant="outline" onClick={cerrar}>
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <>
      {debeCambiarContrasena ? <PantallaCambioContrasena /> : children}
      {isError && (
        <p role="alert" className="text-destructive text-sm">
          No se pudo cerrar la sesión. Inténtelo de nuevo.
        </p>
      )}
      <BotonCerrarSesion alCerrar={cerrar} pendiente={isPending} />
    </>
  );
}
