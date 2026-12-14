import { Button } from '@/components/ui/button';

export function BotonCerrarSesion({
  alCerrar,
  pendiente,
}: {
  alCerrar: () => void;
  pendiente: boolean;
}) {
  return (
    <Button
      variant="link"
      className="text-white hover:text-white focus-visible:text-foreground"
      onClick={alCerrar}
      disabled={pendiente}
    >
      Cerrar sesión
    </Button>
  );
}
