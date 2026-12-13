import { useState } from 'react';
import { Puede } from '@/features/autorizacion/Puede';
import { GuardiaSesion } from '@/features/autenticacion/GuardiaSesion';
import { EstadoSistema } from '@/features/salud/EstadoSistema';
import { PantallaSeguridad } from '@/features/seguridad/PantallaSeguridad';
import { Button } from '@/components/ui/button';

type Vista = 'inicio' | 'seguridad';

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
  return (
    <>
      <Puede modulo="SEGURIDAD" accion="VER">
        <nav aria-label="Secciones" className="flex gap-2">
          <Button
            variant={vista === 'inicio' ? 'default' : 'outline'}
            onClick={() => setVista('inicio')}
          >
            Inicio
          </Button>
          <Button
            variant={vista === 'seguridad' ? 'default' : 'outline'}
            onClick={() => setVista('seguridad')}
          >
            Seguridad
          </Button>
        </nav>
      </Puede>
      {vista === 'seguridad' ? <PantallaSeguridad /> : <EstadoSistema />}
    </>
  );
}
