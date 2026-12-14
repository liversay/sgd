import { useQueryClient } from '@tanstack/react-query';
import { useAccion } from '@/components/acciones';
import { Button } from '@/components/ui/button';
import { PanelDetalle } from '@/components/ui/paneles';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { editarTipo, type TipoDocumento } from '@/lib/tipos-api';
import { SeccionCampos } from './SeccionCampos';
import { SeccionFlujo } from './SeccionFlujo';
import { SeccionReglas } from './SeccionReglas';
import { SeccionSubtipos } from './SeccionSubtipos';

/** Un tipo: su marca de confidencial, sus subtipos (solo de valor), sus campos adicionales y sus reglas de extracción. */
export function DetalleTipo({
  tipo,
  puedeCrear,
  puedeEditar,
  alCerrar,
}: {
  tipo: TipoDocumento;
  puedeCrear: boolean;
  puedeEditar: boolean;
  alCerrar?: () => void;
}) {
  const cliente = useQueryClient();
  const puede = usePermiso();
  const marcar = !tipo.confidencialPorDefecto;
  const cambiar = useAccion({
    fn: () => editarTipo(tipo.id, { confidencialPorDefecto: marcar }, tipo.actualizadoEn),
    confirmacion: () => ({
      titulo: marcar
        ? `¿Marcar ${tipo.codigo} como confidencial?`
        : `¿Quitar la marca de confidencial a ${tipo.codigo}?`,
      mensaje: 'Solo afecta a los registros nuevos.',
      confirmar: marcar ? 'Marcar como confidencial' : 'Quitar la marca',
    }),
    exito: () =>
      marcar
        ? `${tipo.codigo} quedó como confidencial.`
        : `${tipo.codigo} dejó de ser confidencial.`,
    alExito: () => cliente.invalidateQueries({ queryKey: ['tipos'] }),
  });

  return (
    <PanelDetalle titulo={`${tipo.codigo} · ${tipo.nombre}`} {...(alCerrar && { alCerrar })}>
      <div className="tarjeta flex flex-wrap items-center justify-between gap-4 p-4">
        <span>
          Confidencial por defecto: <strong>{tipo.confidencialPorDefecto ? 'sí' : 'no'}</strong>
          <span className="text-muted-foreground block">Solo afecta a los registros nuevos.</span>
        </span>
        {puedeEditar && (
          <Button
            variant="secondary"
            disabled={cambiar.pendiente}
            onClick={() => void cambiar.pedir(undefined)}
          >
            {tipo.confidencialPorDefecto ? 'Quitar la marca' : 'Marcar como confidencial'}
          </Button>
        )}
      </div>
      {tipo.categoria === 'VALOR' && (
        <SeccionSubtipos tipoId={tipo.id} puedeCrear={puedeCrear} puedeEditar={puedeEditar} />
      )}
      <SeccionCampos
        tipoId={tipo.id}
        versionTipo={tipo.actualizadoEn}
        puedeCrear={puedeCrear}
        puedeEditar={puedeEditar}
      />
      {puede('ADMINISTRACION', 'VER', tipo.categoria) && (
        <SeccionFlujo
          tipoId={tipo.id}
          categoria={tipo.categoria}
          puedeConfigurar={puede('ADMINISTRACION', 'CONFIGURAR', tipo.categoria)}
        />
      )}
      <SeccionReglas
        tipoId={tipo.id}
        categoria={tipo.categoria}
        puedeCrear={puedeCrear}
        puedeEditar={puedeEditar}
      />
    </PanelDetalle>
  );
}
