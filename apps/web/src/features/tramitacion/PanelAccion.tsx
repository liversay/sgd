import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { MIN_COMENTARIO_TRAMITE, type CategoriaDocumento } from '@sgd/shared';
import { useInterfaz } from '@/components/interfaz';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { Select, Textarea } from '@/components/ui/input';
import { ResumenErrores, type Errores } from '@/components/ui/resumen-errores';
import {
  destinosDeDevolucion,
  hacerAccion,
  motivosActivos,
  reasignables,
  type AccionTramite,
} from '@/lib/tramitacion-api';
import { maximo, minimoTexto, requerido, validar } from '@/lib/validacion';

const ETIQUETAS: Record<AccionTramite, string> = {
  aprobar: 'Aprobar',
  rechazar: 'Rechazar',
  devolver: 'Devolver',
  reenviar: 'Reenviar',
  reasignar: 'Asignar',
  archivar: 'Archivar',
  anular: 'Anular',
};
/** Qué pasa al confirmar, en lenguaje claro: lo que la persona lee antes de decidir. */
const EFECTO: Record<AccionTramite, string> = {
  aprobar: 'pasará a la siguiente etapa o se finalizará si era la última.',
  rechazar: 'quedará rechazado y se avisará a quien lo registró.',
  devolver: 'volverá a la etapa o a la oficina de origen que elija.',
  reenviar: 'volverá a tramitarse desde el principio del flujo.',
  reasignar: 'quedará a cargo de la persona que elija.',
  archivar: 'quedará archivado y ya no se tramitará.',
  anular: 'quedará anulado. Esta acción no se puede deshacer.',
};
const PARTICIPIO: Record<AccionTramite, string> = {
  aprobar: 'aprobó',
  rechazar: 'rechazó',
  devolver: 'devolvió',
  reenviar: 'reenvió',
  reasignar: 'asignó',
  archivar: 'archivó',
  anular: 'anuló',
};
const CRITICAS: AccionTramite[] = ['rechazar', 'anular', 'archivar'];
const ORIGEN = 'origen';

/** El formulario de una acción de trámite sobre un documento (docs/05 §5.6). */
export function PanelAccion({
  categoria,
  documentoId,
  numero,
  accion,
  onCerrar,
}: {
  categoria: CategoriaDocumento;
  documentoId: string;
  numero?: string;
  accion: AccionTramite;
  onCerrar: () => void;
}) {
  const cliente = useQueryClient();
  const { confirmar, avisar } = useInterfaz();
  const [comentario, setComentario] = useState('');
  const [motivoId, setMotivoId] = useState('');
  const [destino, setDestino] = useState('');
  const [usuarioId, setUsuarioId] = useState('');
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);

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

  const etiqueta = ETIQUETAS[accion];
  const nombre = numero ?? 'el documento';
  const enviar = useMutation({
    mutationFn: () =>
      hacerAccion(categoria, documentoId, accion, {
        comentario: comentario.trim(),
        ...(pideMotivo ? { motivoId } : {}),
        ...(accion === 'devolver' && destino
          ? { etapaDestinoId: destino === ORIGEN ? null : destino }
          : {}),
        ...(accion === 'reasignar' ? { usuarioDestinoId: usuarioId } : {}),
      }),
    onSuccess: async () => {
      await cliente.invalidateQueries({ queryKey: ['bandeja'] });
      await cliente.invalidateQueries({ queryKey: ['bandejas'] });
      await cliente.invalidateQueries({ queryKey: ['documento-tramite', documentoId] });
      avisar('exito', `Se ${PARTICIPIO[accion]} ${nombre}.`);
      onCerrar();
    },
    onError: (e) => avisar('error', e.message),
  });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const encontrados = validar(
      { motivo: motivoId, destino, usuario: usuarioId, comentario },
      {
        ...(pideMotivo && { motivo: [requerido('Elija un motivo')] }),
        ...(accion === 'devolver' && { destino: [requerido('Elija a dónde se devuelve')] }),
        ...(accion === 'reasignar' && { usuario: [requerido('Elija a quién se asigna')] }),
        comentario: [
          requerido('Escriba un comentario que explique la acción'),
          minimoTexto(
            MIN_COMENTARIO_TRAMITE,
            `El comentario debe tener al menos ${MIN_COMENTARIO_TRAMITE} caracteres`,
          ),
          maximo(500, 'El comentario no puede pasar de 500 caracteres'),
        ],
      },
    );
    setErrores(encontrados);
    setIntento((n) => n + 1);
    if (Object.keys(encontrados).length > 0) return;
    const ok = await confirmar({
      titulo: `¿${etiqueta} ${nombre}?`,
      mensaje: `El documento ${EFECTO[accion]}`,
      confirmar: `${etiqueta} documento`,
      peligro: CRITICAS.includes(accion),
    });
    if (ok) enviar.mutate();
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label={`Formulario para ${etiqueta.toLowerCase()}`}
      className="flex max-w-xl flex-col gap-5"
    >
      <h4 className="text-xl">
        {etiqueta} {nombre}
      </h4>
      <ResumenErrores errores={errores} version={intento} />
      {pideMotivo && (
        <Campo id="motivo" etiqueta="Motivo" error={errores.motivo}>
          {(p) => (
            <Select
              {...p}
              value={motivoId}
              onChange={(e) => setMotivoId(e.target.value)}
              aria-label="Motivo"
            >
              <option value="">Elija un motivo</option>
              {motivos.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.descripcion}
                </option>
              ))}
            </Select>
          )}
        </Campo>
      )}
      {accion === 'devolver' && (
        <Campo id="destino" etiqueta="Devolver a" error={errores.destino}>
          {(p) => (
            <Select
              {...p}
              value={destino}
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
            </Select>
          )}
        </Campo>
      )}
      {accion === 'reasignar' && (
        <Campo id="usuario" etiqueta="Asignar a" error={errores.usuario}>
          {(p) => (
            <Select
              {...p}
              value={usuarioId}
              onChange={(e) => setUsuarioId(e.target.value)}
              aria-label="Usuario de destino"
            >
              <option value="">Elija un usuario</option>
              {candidatos.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.areaCodigo ? `${c.nombreCompleto} (${c.areaCodigo})` : c.nombreCompleto}
                </option>
              ))}
            </Select>
          )}
        </Campo>
      )}
      <Campo
        id="comentario"
        etiqueta="Comentario"
        ayuda={`Obligatorio, de al menos ${MIN_COMENTARIO_TRAMITE} caracteres. Queda en el historial del documento.`}
        error={errores.comentario}
      >
        {(p) => (
          <Textarea
            {...p}
            rows={3}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            aria-label="Comentario"
          />
        )}
      </Campo>
      <div className="flex flex-wrap gap-4">
        <Button
          type="submit"
          variant={CRITICAS.includes(accion) ? 'warning' : 'primary'}
          disabled={enviar.isPending}
        >
          {etiqueta}
        </Button>
        <Button type="button" variant="secondary" onClick={onCerrar}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export { ETIQUETAS };
