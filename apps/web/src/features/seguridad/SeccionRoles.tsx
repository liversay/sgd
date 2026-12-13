import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { crearRol, editarRol, type Rol } from '@/lib/seguridad-api';

/** Lista de roles; con `SEGURIDAD · CREAR` y `EDITAR`, crea roles y los activa o desactiva. */
export function SeccionRoles({
  roles,
  puedeCrear,
  puedeEditar,
}: {
  roles: Rol[];
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['seguridad', 'roles'] });

  const crear = useMutation({
    mutationFn: crearRol,
    onSuccess: async () => {
      setCodigo('');
      setNombre('');
      await refrescar();
    },
  });
  const cambiar = useMutation({
    mutationFn: ({ id, activo }: { id: string; activo: boolean }) => editarRol(id, { activo }),
    onSuccess: refrescar,
  });
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    crear.mutate({ codigo, nombre });
  };

  return (
    <section aria-labelledby="titulo-roles" className="flex flex-col gap-3">
      <h3 id="titulo-roles" className="text-lg font-semibold">
        Roles
      </h3>
      <Card>
        <CardContent>
          <ul className="flex flex-col gap-2">
            {roles.map((rol) => (
              <li key={rol.id} className="flex items-center justify-between gap-3">
                <span>
                  <strong>{rol.codigo}</strong> · {rol.nombre}{' '}
                  {!rol.activo && <Badge variant="secondary">inactivo</Badge>}
                </span>
                {puedeEditar && (
                  <Button
                    variant="outline"
                    disabled={cambiar.isPending}
                    onClick={() => cambiar.mutate({ id: rol.id, activo: !rol.activo })}
                  >
                    {rol.activo ? 'Desactivar' : 'Activar'}{' '}
                    <span className="sr-only">{rol.codigo}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {cambiar.isError && (
        <p role="alert" className="text-destructive text-sm">
          {cambiar.error.message}
        </p>
      )}
      {puedeCrear && (
        <form onSubmit={enviar} className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="rol-codigo">Código del rol</Label>
            <Input id="rol-codigo" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="rol-nombre">Nombre del rol</Label>
            <Input id="rol-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </div>
          <Button type="submit" disabled={crear.isPending}>
            Crear rol
          </Button>
          {crear.isError && (
            <p role="alert" className="text-destructive w-full text-sm">
              {crear.error.message}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
