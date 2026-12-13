import { useState } from 'react';
import { Puede } from '@/features/autorizacion/Puede';
import { GuardiaSesion } from '@/features/autenticacion/GuardiaSesion';
import { EstadoSistema } from '@/features/salud/EstadoSistema';
import { PantallaAdministracion } from '@/features/administracion/PantallaAdministracion';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { PantallaSeguridad } from '@/features/seguridad/PantallaSeguridad';
import { Button } from '@/components/ui/button';

type Vista = 'inicio' | 'administracion' | 'seguridad';

export function App() {
  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold text-balance">Sistema de Gestión Documental</h1>
      <GuardiaSesion>
        <Vistas />
      </GuardiaSesion>
    </main>
  );
}

function Vistas() {
  const [vista, setVista] = useState<Vista>('inicio');
  const puede = usePermiso();
  const hayNavegacion = puede('SEGURIDAD', 'VER') || puede('ADMINISTRACION', 'VER');
  return (
    <>
      {hayNavegacion && (
        <nav aria-label="Secciones" className="flex gap-2">
          <Button
            variant={vista === 'inicio' ? 'default' : 'outline'}
            onClick={() => setVista('inicio')}
          >
            Inicio
          </Button>
          <Button
            variant={vista === 'administracion' ? 'default' : 'outline'}
            onClick={() => setVista('administracion')}
          >
            Administración
          </Button>
          <Puede modulo="SEGURIDAD" accion="VER">
            <Button
              variant={vista === 'seguridad' ? 'default' : 'outline'}
              onClick={() => setVista('seguridad')}
            >
              Seguridad
            </Button>
          </Puede>
        </nav>
      )}
      {vista === 'seguridad' ? (
        <PantallaSeguridad />
      ) : vista === 'administracion' ? (
        <PantallaAdministracion />
      ) : (
        <EstadoSistema />
      )}
    </>
  );
}
