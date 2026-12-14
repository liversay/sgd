import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function BotonCerrarSesion({
  alCerrar,
  pendiente,
}: {
  alCerrar: () => void;
  pendiente: boolean;
}) {
  return (
    <Button variant="secondary" tamano="compacto" onClick={alCerrar} disabled={pendiente}>
      <LogOut aria-hidden="true" />
      Cerrar sesión
    </Button>
  );
}
