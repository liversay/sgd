import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cambiarContrasena } from '@/lib/administracion-api';

/** Con una contraseña temporal solo se puede cambiarla (docs/06 §2.4). */
export function PantallaCambioContrasena() {
  const cliente = useQueryClient();
  const [error, setError] = useState('');
  const cambiar = useMutation({
    mutationFn: cambiarContrasena,
    // Las variables llevan las contraseñas: no se quedan en la caché.
    gcTime: 0,
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['sesion'] }),
    onError: (e) => setError(e.message),
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const nueva = String(datos.get('nueva'));
    if (nueva !== String(datos.get('confirmacion'))) {
      setError('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    setError('');
    cambiar.mutate({ actual: String(datos.get('actual')), nueva });
  }

  return (
    <Card>
      <CardContent>
        <form method="post" onSubmit={enviar} className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Cambie su contraseña</h2>
          <p className="text-muted-foreground text-sm">
            Su contraseña es temporal. Elija una nueva de 12 caracteres o más, que no sea común ni
            contenga su correo o su nombre.
          </p>
          <div className="flex flex-col gap-2">
            <Label htmlFor="actual">Contraseña actual</Label>
            <Input
              id="actual"
              name="actual"
              type="password"
              autoComplete="current-password"
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="nueva">Nueva contraseña</Label>
            <Input
              id="nueva"
              name="nueva"
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="confirmacion">Repita la nueva contraseña</Label>
            <Input
              id="confirmacion"
              name="confirmacion"
              type="password"
              autoComplete="new-password"
              required
            />
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <Button type="submit" disabled={cambiar.isPending}>
            Cambiar contraseña
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
