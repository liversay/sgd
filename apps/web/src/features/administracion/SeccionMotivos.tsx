import { TIPOS_MOTIVO } from '@sgd/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { crearMotivo, editarMotivo, listarMotivos, type Motivo } from '@/lib/administracion-api';

const ETIQUETA: Record<Motivo['tipo'], string> = {
  RECHAZO: 'Rechazo',
  DEVOLUCION: 'Devolución',
  ANULACION: 'Anulación',
};
const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';

/** Motivos de rechazo, devolución y anulación (BR-34, BR-35, BR-51). */
export function SeccionMotivos({
  puedeCrear,
  puedeEditar,
}: {
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const motivos = useQuery({ queryKey: ['administracion', 'motivos'], queryFn: listarMotivos });
  const [error, setError] = useState('');
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['administracion', 'motivos'] });

  const crear = useMutation({
    mutationFn: crearMotivo,
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });
  const cambiar = useMutation({
    mutationFn: ({ id, activo }: { id: string; activo: boolean }) => editarMotivo(id, { activo }),
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const d = new FormData(formulario);
    crear.mutate(
      {
        tipo: String(d.get('tipo')) as Motivo['tipo'],
        codigo: String(d.get('codigo')),
        descripcion: String(d.get('descripcion')),
      },
      { onSuccess: () => formulario.reset() },
    );
  }

  return (
    <section aria-labelledby="titulo-motivos" className="flex flex-col gap-3">
      <h3 id="titulo-motivos" className="text-lg font-semibold">
        Motivos
      </h3>
      {motivos.isPending && <p role="status">Cargando motivos…</p>}
      {motivos.isError && (
        <p role="alert" className="text-destructive">
          No se pudieron cargar los motivos.
        </p>
      )}
      {motivos.data && (
        <Card>
          <CardContent>
            {motivos.data.length === 0 && (
              <p className="text-muted-foreground text-sm">Todavía no hay motivos.</p>
            )}
            <ul className="flex flex-col gap-2">
              {motivos.data.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3">
                  <span>
                    <Badge variant="secondary">{ETIQUETA[m.tipo]}</Badge>{' '}
                    <strong>{m.codigo}</strong> · {m.descripcion}{' '}
                    {!m.activo && <Badge variant="secondary">inactivo</Badge>}
                  </span>
                  {puedeEditar && (
                    <Button
                      variant="outline"
                      disabled={cambiar.isPending}
                      onClick={() => cambiar.mutate({ id: m.id, activo: !m.activo })}
                    >
                      {m.activo ? 'Desactivar' : 'Activar'}{' '}
                      <span className="sr-only">el motivo {m.codigo}</span>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {puedeCrear && (
        <form
          onSubmit={enviar}
          className="flex flex-wrap items-end gap-3"
          aria-label="Nuevo motivo"
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="motivo-tipo">Tipo de motivo</Label>
            <select id="motivo-tipo" name="tipo" className={selector}>
              {TIPOS_MOTIVO.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="motivo-codigo">Código del motivo</Label>
            <Input id="motivo-codigo" name="codigo" required maxLength={40} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="motivo-descripcion">Descripción del motivo</Label>
            <Input id="motivo-descripcion" name="descripcion" required maxLength={200} />
          </div>
          <Button type="submit" disabled={crear.isPending}>
            Crear motivo
          </Button>
        </form>
      )}
    </section>
  );
}
