import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { Input } from '@/components/ui/input';
import { ResumenErrores, type Errores } from '@/components/ui/resumen-errores';
import { Pagina } from '@/components/marco';
import { useInterfaz } from '@/components/interfaz';
import { cambiarContrasena } from '@/lib/administracion-api';
import { minimo, requerido, validar, valoresDe } from '@/lib/validacion';

/** Con una contraseña temporal solo se puede cambiarla (docs/06 §2.4). */
export function PantallaCambioContrasena() {
  const cliente = useQueryClient();
  const { confirmar, avisar } = useInterfaz();
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);
  const cambiar = useMutation({
    mutationFn: cambiarContrasena,
    // Las variables llevan las contraseñas: no se quedan en la caché.
    gcTime: 0,
    onSuccess: async () => {
      avisar('exito', 'Su contraseña se cambió. Ya puede usar el sistema.');
      await cliente.invalidateQueries({ queryKey: ['sesion'] });
    },
    onError: (e) => setErrores({ actual: e.message }),
  });

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const v = valoresDe(evento.currentTarget);
    const encontrados = validar(v, {
      actual: [requerido('Escriba su contraseña actual')],
      nueva: [
        requerido('Escriba la nueva contraseña'),
        minimo(12, 'La nueva contraseña debe tener 12 caracteres o más'),
      ],
      confirmacion: [requerido('Repita la nueva contraseña')],
    });
    if (!encontrados.confirmacion && v.nueva !== v.confirmacion) {
      encontrados.confirmacion = 'La confirmación no coincide con la nueva contraseña';
    }
    setErrores(encontrados);
    setIntento((n) => n + 1);
    if (Object.keys(encontrados).length > 0) return;
    const ok = await confirmar({
      titulo: '¿Cambiar su contraseña?',
      mensaje: 'Usará la nueva contraseña la próxima vez que inicie sesión.',
      confirmar: 'Cambiar contraseña',
    });
    if (ok) cambiar.mutate({ actual: v.actual!, nueva: v.nueva! });
  }

  return (
    <Pagina
      titulo="Cambie su contraseña"
      descripcion="Su contraseña es temporal. Elija una nueva de 12 caracteres o más, que no sea común ni contenga su correo o su nombre."
    >
      <div className="flex max-w-xl flex-col gap-6">
        <ResumenErrores errores={errores} version={intento} />
        <form method="post" noValidate onSubmit={enviar} className="flex flex-col gap-6">
          <Campo id="actual" etiqueta="Contraseña actual" error={errores.actual}>
            {(p) => <Input {...p} name="actual" type="password" autoComplete="current-password" />}
          </Campo>
          <Campo
            id="nueva"
            etiqueta="Nueva contraseña"
            ayuda="Al menos 12 caracteres."
            error={errores.nueva}
          >
            {(p) => <Input {...p} name="nueva" type="password" autoComplete="new-password" />}
          </Campo>
          <Campo
            id="confirmacion"
            etiqueta="Repita la nueva contraseña"
            error={errores.confirmacion}
          >
            {(p) => (
              <Input {...p} name="confirmacion" type="password" autoComplete="new-password" />
            )}
          </Campo>
          <Button type="submit" disabled={cambiar.isPending} className="self-start">
            Cambiar contraseña
          </Button>
        </form>
      </div>
    </Pagina>
  );
}
