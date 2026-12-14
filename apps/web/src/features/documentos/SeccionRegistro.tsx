import { useState } from 'react';
import type { CategoriaDocumento } from '@sgd/shared';
import { Pagina } from '@/components/marco';
import { Pestanas } from '@/components/ui/navegacion';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { PantallaRegistro } from './PantallaRegistro';

const NOMBRE: Record<CategoriaDocumento, string> = {
  ADMINISTRATIVO: 'Administrativo',
  VALOR: 'De valor',
};

/** Registro de documentos: una pestaña por categoría que el usuario puede registrar. */
export function SeccionRegistro() {
  const puede = usePermiso();
  const categorias = (['ADMINISTRATIVO', 'VALOR'] as CategoriaDocumento[]).filter((c) =>
    puede('REGISTRO', 'CREAR', c),
  );
  const [activa, setActiva] = useState<CategoriaDocumento>(categorias[0] ?? 'ADMINISTRATIVO');
  return (
    <Pagina
      titulo="Registro de documentos"
      descripcion="Dé de alta un documento. Al registrarlo recibe su número y entra a la primera etapa de su flujo."
      migas={[
        { texto: 'Inicio', alIr: () => (window.location.hash = '#/inicio') },
        { texto: 'Registro' },
      ]}
    >
      <Pestanas
        etiqueta="Categoría del documento"
        pestanas={categorias.map((c) => ({ id: c.toLowerCase(), etiqueta: NOMBRE[c] }))}
        activa={activa.toLowerCase()}
        alCambiar={(id) => setActiva(id.toUpperCase() as CategoriaDocumento)}
      >
        <PantallaRegistro key={activa} categoria={activa} />
      </Pestanas>
    </Pagina>
  );
}
