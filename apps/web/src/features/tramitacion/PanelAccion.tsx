import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { CategoriaDocumento } from '@sgd/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  destinosDeDevolucion,
  hacerAccion,
  motivosActivos,
  reasignables,
  type AccionTramite,
} from '@/lib/tramitacion-api';

const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';

const ETIQUETAS: Record<AccionTramite, string> = {
  aprobar: 'Aprobar',
  rechazar: 'Rechazar',
  devolver: 'Devolver',
  reenviar: 'Reenviar',
  reasignar: 'Asignar',
  archivar: 'Archivar',
  anular: 'Anular',
};
const ORIGEN = 'origen';

/** El formulario de una acción de trámite sobre un documento (docs/05 §5.6). */
export function PanelAccion({
  categoria,
  documentoId,
  accion,
  onCerrar,
}: {
  categoria: CategoriaDocumento;
  documentoId: string;
  accion: AccionTramite;
  onCerrar: () => void;
}) {
  const cliente = useQueryClient();
  const [comentario, setComentario] = useState('');
  const [motivoId, setMotivoId] = useState('');
  const [destino, setDestino] = useState('');
  const [usuarioId, setUsuarioId] = useState('');

  const pideMotivo = accion === 'rechazar' || accion === 'devolver' || accion === 'anular';
  const motivos = useQuery({
    queryKey: ['motivos', accion],
    queryFn: () =>
      motivosActivos(
        accion === 'rechazar' ? 'RECHAZO' : accion === 'anular' ? 'ANULACION' : 'DEVOLUCION',
      ),
    enabled: pideMotivo,
  });
  const destinos = useQuery({
    queryKey: ['destinos', documentoId],
    queryFn: () => destinosDeDevolucion(categoria, documentoId),
    enabled: accion === 'devolver',
  });
  const candidatos = useQuery({
    queryKey: ['reasignables', documentoId],
    queryFn: () => reasignables(categoria, documentoId),
    enabled: accion === 'reasignar',
  });

  const enviar = useMutation({
    mutationFn: () =>
      hacerAccion(categoria, documentoId, accion, {
        ...(comentario.trim() ? { comentario } : {}),
        ...(pideMotivo ? { motivoId } : {}),
        ...(accion === 'devolver' && destino
          ? { etapaDestinoId: destino === ORIGEN ? null : destino }
          : {}),
        ...(accion === 'reasignar' ? { usuarioDestinoId: usuarioId } : {}),
      }),
    onSuccess: async () => {
      await cliente.invalidateQueries({ queryKey: ['bandeja'] });
      await cliente.invalidateQueries({ queryKey: ['documento-tramite', documentoId] });
      onCerrar();
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    enviar.mutate();
  };
  const etiqueta = ETIQUETAS[accion];
  const comentarioObligatorio =
    accion === 'rechazar' || accion === 'devolver' || accion === 'anular';

  return (
    <form
      onSubmit={onSubmit}
      aria-label={`Formulario para ${etiqueta.toLowerCase()}`}
      className="flex flex-col gap-3"
    >
      {pideMotivo && (
        <label className="flex flex-col gap-1 text-sm">
          Motivo
          <select
            className={selector}
            value={motivoId}
            required
            onChange={(e) => setMotivoId(e.target.value)}
            aria-label="Motivo"
          >
            <option value="">Elija un motivo</option>
            {motivos.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.descripcion}
              </option>
            ))}
          </select>
        </label>
      )}
      {accion === 'devolver' && (
        <label className="flex flex-col gap-1 text-sm">
          Devolver a
          <select
            className={selector}
            value={destino}
            required
            onChange={(e) => setDestino(e.target.value)}
            aria-label="Destino de la devolución"
          >
            <option value="">Elija el destino</option>
            {destinos.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {`Etapa ${d.orden}: ${d.nombre}`}
              </option>
            ))}
            <option value={ORIGEN}>Oficina de origen (registrador)</option>
          </select>
        </label>
      )}
      {accion === 'reasignar' && (
        <label className="flex flex-col gap-1 text-sm">
          Asignar a
          <select
            className={selector}
            value={usuarioId}
            required
            onChange={(e) => setUsuarioId(e.target.value)}
            aria-label="Usuario de destino"
          >
            <option value="">Elija un usuario</option>
            {candidatos.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.areaCodigo ? `${c.nombreCompleto} (${c.areaCodigo})` : c.nombreCompleto}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm">
        {comentarioObligatorio ? 'Comentario (obligatorio)' : 'Comentario (opcional)'}
        <Input
          value={comentario}
          required={comentarioObligatorio}
          onChange={(e) => setComentario(e.target.value)}
          aria-label="Comentario"
        />
      </label>
      {enviar.isError && (
        <p role="alert" className="text-destructive text-sm">
          {enviar.error.message}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={enviar.isPending}>
          {etiqueta}
        </Button>
        <Button type="button" variant="outline" onClick={onCerrar}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export { ETIQUETAS };
