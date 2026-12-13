import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { crearFeriado, editarFeriado, listarFeriados } from '@/lib/administracion-api';

/** Días feriados (BR-46): se desactivan, nunca se borran (BR-50). */
export function SeccionFeriados({
  puedeCrear,
  puedeEditar,
}: {
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const feriados = useQuery({ queryKey: ['administracion', 'feriados'], queryFn: listarFeriados });
  const [error, setError] = useState('');
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['administracion', 'feriados'] });

  const crear = useMutation({
    mutationFn: crearFeriado,
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });
  const cambiar = useMutation({
    mutationFn: ({ id, activo }: { id: string; activo: boolean }) => editarFeriado(id, { activo }),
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
      { fecha: String(d.get('fecha')), descripcion: String(d.get('descripcion')) },
      { onSuccess: () => formulario.reset() },
    );
  }

  return (
    <section aria-labelledby="titulo-feriados" className="flex flex-col gap-3">
      <h3 id="titulo-feriados" className="text-lg font-semibold">
        Feriados
      </h3>
      {feriados.isPending && <p role="status">Cargando feriados…</p>}
      {feriados.isError && (
        <p role="alert" className="text-destructive">
          No se pudieron cargar los feriados.
        </p>
      )}
      {feriados.data && (
        <Card>
          <CardContent>
            {feriados.data.length === 0 && (
              <p className="text-muted-foreground text-sm">Todavía no hay feriados.</p>
            )}
            <ul className="flex flex-col gap-2">
              {feriados.data.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3">
                  <span>
                    <strong>{f.fecha}</strong> · {f.descripcion}{' '}
                    {!f.activo && <Badge variant="secondary">inactivo</Badge>}
                  </span>
                  {puedeEditar && (
                    <Button
                      variant="outline"
                      disabled={cambiar.isPending}
                      onClick={() => cambiar.mutate({ id: f.id, activo: !f.activo })}
                    >
                      {f.activo ? 'Desactivar' : 'Activar'}{' '}
                      <span className="sr-only">el feriado {f.fecha}</span>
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
          aria-label="Nuevo feriado"
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="feriado-fecha">Fecha del feriado</Label>
            <Input id="feriado-fecha" name="fecha" type="date" required />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="feriado-descripcion">Descripción del feriado</Label>
            <Input id="feriado-descripcion" name="descripcion" required maxLength={200} />
          </div>
          <Button type="submit" disabled={crear.isPending}>
            Crear feriado
          </Button>
        </form>
      )}
    </section>
  );
}
