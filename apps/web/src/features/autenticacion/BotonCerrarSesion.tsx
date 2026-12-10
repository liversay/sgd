import { Button } from '@/components/ui/button';

export function BotonCerrarSesion({
  alCerrar,
  pendiente,
}: {
  alCerrar: () => void;
  pendiente: boolean;
}) {
  return (
    <Button variant="outline" className="self-start" onClick={alCerrar} disabled={pendiente}>
      Cerrar sesión
    </Button>
  );
}
