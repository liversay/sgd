import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { crearArea, editarArea, listarAreas, type Usuario } from '@/lib/administracion-api';

/** Oficinas: toda oficina activa tiene un jefe (BR-42). */
export function SeccionOficinas({
  usuarios,
  puedeCrear,
  puedeEditar,
}: {
  usuarios: Usuario[];
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const areas = useQuery({ queryKey: ['administracion', 'areas'], queryFn: listarAreas });
  const [error, setError] = useState('');
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['administracion', 'areas'] });
  const nombreDe = (id: string | null) => usuarios.find((u) => u.id === id)?.nombreCompleto;

  const crear = useMutation({
    mutationFn: crearArea,
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });
  const cambiar = useMutation({
    mutationFn: ({ id, ...cambios }: { id: string; activo?: boolean; jefeUsuarioId?: string }) =>
      editarArea(id, cambios),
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
        codigo: String(d.get('codigo')),
        nombre: String(d.get('nombre')),
        jefeUsuarioId: String(d.get('jefe')),
      },
      { onSuccess: () => formulario.reset() },
    );
  }

  const activos = usuarios.filter((u) => u.activo);
  return (
    <section aria-labelledby="titulo-oficinas" className="flex flex-col gap-3">
      <h3 id="titulo-oficinas" className="text-lg font-semibold">
        Oficinas
      </h3>
      {areas.isPending && <p role="status">Cargando oficinas…</p>}
      {areas.isError && (
        <p role="alert" className="text-destructive">
          No se pudieron cargar las oficinas.
        </p>
      )}
      {areas.data && (
        <Card>
          <CardContent>
            <ul className="flex flex-col gap-2">
              {areas.data.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3">
                  <span>
                    <strong>{a.codigo}</strong> · {a.nombre}
                    {nombreDe(a.jefeUsuarioId) && <> · jefe: {nombreDe(a.jefeUsuarioId)}</>}{' '}
                    {!a.activo && <Badge variant="secondary">inactiva</Badge>}
                  </span>
                  {puedeEditar && (
                    <Button
                      variant="outline"
                      disabled={cambiar.isPending}
                      onClick={() => cambiar.mutate({ id: a.id, activo: !a.activo })}
                    >
                      {a.activo ? 'Desactivar' : 'Activar'}{' '}
                      <span className="sr-only"> la oficina {a.codigo}</span>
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
          aria-label="Nueva oficina"
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="oficina-codigo">Código de la oficina</Label>
            <Input id="oficina-codigo" name="codigo" required maxLength={30} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="oficina-nombre">Nombre de la oficina</Label>
            <Input id="oficina-nombre" name="nombre" required maxLength={120} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="oficina-jefe">Jefe de la oficina</Label>
            <select
              id="oficina-jefe"
              name="jefe"
              required
              defaultValue=""
              className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
            >
              <option value="" disabled>
                Elija un usuario
              </option>
              {activos.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombreCompleto}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" disabled={crear.isPending}>
            Crear oficina
          </Button>
        </form>
      )}
    </section>
  );
}
