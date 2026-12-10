import { GuardiaSesion } from '@/features/autenticacion/GuardiaSesion';
import { EstadoSistema } from '@/features/salud/EstadoSistema';

export function App() {
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold text-balance">Sistema de Gestión Documental</h1>
      <GuardiaSesion>
        <EstadoSistema />
      </GuardiaSesion>
    </main>
  );
}
