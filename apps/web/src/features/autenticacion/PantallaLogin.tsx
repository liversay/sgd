import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useIniciarSesion } from './useSesion';

export function PantallaLogin() {
  const { mutate, isPending, error } = useIniciarSesion();

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    mutate({ email: String(datos.get('email')), password: String(datos.get('password')) });
  }

  return (
    <Card>
      <CardContent>
        {/* `post`: si el script fallara, las credenciales no deben acabar en la URL. */}
        <form method="post" onSubmit={enviar} className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Iniciar sesión</h2>
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Correo electrónico</Label>
            <Input id="email" name="email" type="email" autoComplete="username" required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error.message}
            </p>
          )}
          <Button type="submit" disabled={isPending}>
            Iniciar sesión
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
