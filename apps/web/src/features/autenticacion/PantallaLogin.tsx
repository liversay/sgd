import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { Input } from '@/components/ui/input';
import { ResumenErrores, type Errores } from '@/components/ui/resumen-errores';
import { correo, requerido, validar, valoresDe } from '@/lib/validacion';
import { useIniciarSesion } from './useSesion';

/** Inicio de sesión: la única pantalla sin sesión. No ofrece alta de cuentas (BR-64). */
export function PantallaLogin() {
  const { mutate, isPending, error } = useIniciarSesion();
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const valores = valoresDe(evento.currentTarget);
    const encontrados = validar(valores, {
      email: [
        requerido('Escriba su correo electrónico'),
        correo('Escriba el correo con el formato nombre@dominio'),
      ],
      password: [requerido('Escriba su contraseña')],
    });
    setErrores(encontrados);
    setIntento((n) => n + 1);
    if (Object.keys(encontrados).length > 0) return;
    mutate({ email: valores.email!.trim(), password: valores.password! });
  }

  return (
    <div className="entrar flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl">Iniciar sesión</h1>
        <p className="text-muted-foreground">
          Entre con el correo y la contraseña que le dio el administrador.
        </p>
      </div>
      <ResumenErrores errores={errores} version={intento} />
      {/* `post` y `noValidate`: si el script fallara, las credenciales no deben acabar en la URL; los errores los muestra la pantalla. */}
      <form method="post" noValidate onSubmit={enviar} className="tarjeta flex flex-col gap-5 p-6">
        <Campo id="email" etiqueta="Correo electrónico" error={errores.email}>
          {(p) => <Input {...p} name="email" type="email" autoComplete="username" />}
        </Campo>
        <Campo id="password" etiqueta="Contraseña" error={errores.password}>
          {(p) => <Input {...p} name="password" type="password" autoComplete="current-password" />}
        </Campo>
        {error && (
          <p
            role="alert"
            className="bg-destructive-suave text-destructive rounded-md px-3 py-2 font-medium"
          >
            {error.message}
          </p>
        )}
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Entrando…' : 'Iniciar sesión'}
        </Button>
      </form>
    </div>
  );
}
