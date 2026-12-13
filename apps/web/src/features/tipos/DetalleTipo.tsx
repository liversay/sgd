import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
}: {
  tipo: TipoDocumento;
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const puede = usePermiso();
  const [error, setError] = useState('');
  const cambiar = useMutation({
    mutationFn: () => editarTipo(tipo.id, { confidencialPorDefecto: !tipo.confidencialPorDefecto }),
    onSuccess: async () => {
      setError('');
      await cliente.invalidateQueries({ queryKey: ['tipos'] });
    },
    onError: (e) => setError(e.message),
  });

  return (
    <section aria-labelledby="titulo-detalle-tipo" className="flex flex-col gap-4">
      <h3 id="titulo-detalle-tipo" className="text-lg font-semibold">
        {tipo.codigo} · {tipo.nombre}
      </h3>
      <Card>
        <CardContent className="flex items-center justify-between gap-3">
          <span>
            Confidencial por defecto: <strong>{tipo.confidencialPorDefecto ? 'sí' : 'no'}</strong>
            <span className="text-muted-foreground block text-sm">
              Solo afecta a los registros nuevos.
            </span>
          </span>
          {puedeEditar && (
            <Button variant="outline" disabled={cambiar.isPending} onClick={() => cambiar.mutate()}>
              {tipo.confidencialPorDefecto ? 'Quitar la marca' : 'Marcar como confidencial'}
            </Button>
          )}
        </CardContent>
      </Card>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {tipo.categoria === 'VALOR' && (
        <SeccionSubtipos tipoId={tipo.id} puedeCrear={puedeCrear} puedeEditar={puedeEditar} />
      )}
      <SeccionCampos tipoId={tipo.id} puedeCrear={puedeCrear} puedeEditar={puedeEditar} />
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
    </section>
  );
}
