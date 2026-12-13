import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { crearSubtipo, editarSubtipo, listarSubtipos } from '@/lib/tipos-api';

/** Subtipos de un tipo de valor (BR-15, BR-23). */
export function SeccionSubtipos({
  tipoId,
  puedeCrear,
  puedeEditar,
}: {
  tipoId: string;
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const clave = ['tipos', tipoId, 'subtipos'];
  const subtipos = useQuery({ queryKey: clave, queryFn: () => listarSubtipos(tipoId) });
  const [error, setError] = useState('');
  const refrescar = () => cliente.invalidateQueries({ queryKey: clave });

  const crear = useMutation({
    mutationFn: (s: { codigo: string; nombre: string }) => crearSubtipo(tipoId, s),
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });
  const cambiar = useMutation({
    mutationFn: ({ id, activo }: { id: string; activo: boolean }) =>
      editarSubtipo(tipoId, id, { activo }),
    onSuccess: refrescar,
    onError: (e) => setError(e.message),
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const d = new FormData(formulario);
    crear.mutate(
      { codigo: String(d.get('codigo')), nombre: String(d.get('nombre')) },
      { onSuccess: () => formulario.reset() },
    );
  }

  return (
    <section aria-labelledby="titulo-subtipos" className="flex flex-col gap-3">
      <h4 id="titulo-subtipos" className="font-medium">
        Subtipos
      </h4>
      {subtipos.isPending && <p role="status">Cargando subtipos…</p>}
      {subtipos.isError && (
        <p role="alert" className="text-destructive">
          No se pudieron cargar los subtipos.
        </p>
      )}
      {subtipos.data && (
        <Card>
          <CardContent>
            {subtipos.data.length === 0 && (
              <p className="text-muted-foreground text-sm">Este tipo todavía no tiene subtipos.</p>
            )}
            <ul className="flex flex-col gap-2">
              {subtipos.data.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3">
                  <span>
                    <strong>{s.codigo}</strong> · {s.nombre}{' '}
                    {!s.activo && <Badge variant="secondary">inactivo</Badge>}
                  </span>
                  {puedeEditar && (
                    <Button
                      variant="outline"
                      disabled={cambiar.isPending}
                      onClick={() => cambiar.mutate({ id: s.id, activo: !s.activo })}
                    >
                      {s.activo ? 'Desactivar' : 'Activar'}{' '}
                      <span className="sr-only">el subtipo {s.codigo}</span>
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
          aria-label="Nuevo subtipo"
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="subtipo-codigo">Código del subtipo</Label>
            <Input id="subtipo-codigo" name="codigo" required maxLength={20} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="subtipo-nombre">Nombre del subtipo</Label>
            <Input id="subtipo-nombre" name="nombre" required maxLength={120} />
          </div>
          <Button type="submit" disabled={crear.isPending}>
            Crear subtipo
          </Button>
        </form>
      )}
    </section>
  );
}
