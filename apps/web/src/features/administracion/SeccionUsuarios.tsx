import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  crearUsuario,
  desbloquearUsuario,
  editarUsuario,
  listarAreas,
  restablecerContrasena,
  type Usuario,
} from '@/lib/administracion-api';
import type { Rol } from '@/lib/seguridad-api';

type Temporal = { para: string; contrasena: string };

/** Alta y mantenimiento de usuarios: la contraseña temporal se muestra una sola vez (BR-64). */
export function SeccionUsuarios({
  usuarios,
  roles,
  puedeCrear,
  puedeEditar,
}: {
  usuarios: Usuario[];
  roles: Rol[];
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const areas = useQuery({ queryKey: ['administracion', 'areas'], queryFn: listarAreas });
  const [temporal, setTemporal] = useState<Temporal | null>(null);
  const [error, setError] = useState('');
  const refrescar = async () => {
    await cliente.invalidateQueries({ queryKey: ['administracion', 'usuarios'] });
    await cliente.invalidateQueries({ queryKey: ['seguridad', 'usuarios'] });
  };
  const alFallar = (e: Error) => setError(e.message);

  const crear = useMutation({
    mutationFn: crearUsuario,
    // La contraseña temporal no se queda en la caché de mutaciones.
    gcTime: 0,
    onSuccess: async ({ usuario, contrasenaTemporal }) => {
      setError('');
      setTemporal({ para: usuario.nombreCompleto, contrasena: contrasenaTemporal });
      await refrescar();
    },
    onError: alFallar,
  });
  const cambiar = useMutation({
    mutationFn: ({ id, activo }: { id: string; activo: boolean }) => editarUsuario(id, { activo }),
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: alFallar,
  });
  const desbloquear = useMutation({
    mutationFn: desbloquearUsuario,
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: alFallar,
  });
  const restablecer = useMutation({
    mutationFn: ({ id }: { id: string; nombre: string }) => restablecerContrasena(id),
    gcTime: 0,
    onSuccess: ({ contrasenaTemporal }, { nombre }) => {
      setError('');
      setTemporal({ para: nombre, contrasena: contrasenaTemporal });
    },
    onError: alFallar,
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const d = new FormData(formulario);
    crear.mutate(
      {
        correo: String(d.get('correo')),
        nombreCompleto: String(d.get('nombre')),
        cargo: String(d.get('cargo')) || undefined,
        areaId: String(d.get('area')) || undefined,
        rolIds: d.getAll('roles').map(String),
      },
      { onSuccess: () => formulario.reset() },
    );
  }

  const bloqueado = (u: Usuario) =>
    u.bloqueadoHasta !== null && new Date(u.bloqueadoHasta) > new Date();

  return (
    <section aria-labelledby="titulo-usuarios" className="flex flex-col gap-3">
      <h3 id="titulo-usuarios" className="text-lg font-semibold">
        Usuarios
      </h3>
      {temporal && (
        <div role="status" className="border-primary flex flex-col gap-2 rounded-md border p-3">
          <p>
            Contraseña temporal de {temporal.para}: <code>{temporal.contrasena}</code>
          </p>
          <p className="text-muted-foreground text-sm">
            Se muestra una sola vez. Entréguela a la persona: deberá cambiarla al iniciar sesión.
          </p>
          <Button variant="outline" className="self-start" onClick={() => setTemporal(null)}>
            Ocultar la contraseña
          </Button>
        </div>
      )}
      <Card>
        <CardContent>
          <ul className="flex flex-col gap-2">
            {usuarios.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  <strong>{u.nombreCompleto}</strong> · {u.correo}{' '}
                  {!u.activo && <Badge variant="secondary">inactivo</Badge>}{' '}
                  {bloqueado(u) && <Badge variant="destructive">bloqueado</Badge>}
                </span>
                {puedeEditar && (
                  <span className="flex gap-2">
                    {bloqueado(u) && (
                      <Button
                        variant="outline"
                        disabled={desbloquear.isPending}
                        onClick={() => desbloquear.mutate(u.id)}
                      >
                        Desbloquear <span className="sr-only"> a {u.nombreCompleto}</span>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      disabled={restablecer.isPending}
                      onClick={() => restablecer.mutate({ id: u.id, nombre: u.nombreCompleto })}
                    >
                      Restablecer contraseña <span className="sr-only"> de {u.nombreCompleto}</span>
                    </Button>
                    <Button
                      variant="outline"
                      disabled={cambiar.isPending}
                      onClick={() => cambiar.mutate({ id: u.id, activo: !u.activo })}
                    >
                      {u.activo ? 'Desactivar' : 'Activar'}{' '}
                      <span className="sr-only"> a {u.nombreCompleto}</span>
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {puedeCrear && (
        <form onSubmit={enviar} className="flex flex-col gap-3" aria-label="Nuevo usuario">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="usuario-correo">Correo del usuario</Label>
              <Input id="usuario-correo" name="correo" type="email" required />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="usuario-nombre">Nombre completo</Label>
              <Input id="usuario-nombre" name="nombre" required maxLength={150} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="usuario-cargo">Cargo</Label>
              <Input id="usuario-cargo" name="cargo" maxLength={100} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="usuario-area">Oficina del usuario</Label>
              <select
                id="usuario-area"
                name="area"
                defaultValue=""
                className="border-input h-9 rounded-md border bg-transparent px-2 text-sm"
              >
                <option value="">Sin oficina</option>
                {(areas.data ?? [])
                  .filter((a) => a.activo)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.codigo} · {a.nombre}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <fieldset className="flex flex-wrap gap-4">
            <legend className="text-sm font-medium">Roles iniciales</legend>
            {roles
              .filter((r) => r.activo)
              .map((r) => (
                <label key={r.id} className="flex items-center gap-1 text-sm">
                  <input type="checkbox" name="roles" value={r.id} /> {r.codigo}
                </label>
              ))}
          </fieldset>
          <Button type="submit" className="self-start" disabled={crear.isPending}>
            Crear usuario
          </Button>
        </form>
      )}
    </section>
  );
}
