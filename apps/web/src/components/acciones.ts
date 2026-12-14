import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { Errores } from '@/components/ui/resumen-errores';
import { validar, type Regla } from '@/lib/validacion';
import { useInterfaz, type OpcionesConfirmacion } from './interfaz';

/**
 * Una acción que cambia datos: pide confirmación, la ejecuta y avisa el resultado.
 * Es el único camino de las pantallas para escribir, así ninguna se salta la confirmación.
 */
export function useAccion<V, R>({
  fn,
  confirmacion,
  exito,
  alExito,
  sensible,
}: {
  fn: (variables: V) => Promise<R>;
  confirmacion: (variables: V) => OpcionesConfirmacion;
  exito: (resultado: R, variables: V) => string;
  alExito?: (resultado: R, variables: V) => unknown;
  /** La respuesta lleva una contraseña: no se queda en la caché. */
  sensible?: boolean;
}) {
  const { confirmar, avisar } = useInterfaz();
  const mutacion = useMutation({
    mutationFn: fn,
    ...(sensible && { gcTime: 0 }),
    onSuccess: async (resultado, variables) => {
      avisar('exito', exito(resultado, variables));
      await alExito?.(resultado, variables);
    },
    onError: (e) => avisar('error', e.message),
  });
  const pedir = async (variables: V) => {
    if (await confirmar(confirmacion(variables))) mutacion.mutate(variables);
  };
  return { pedir, pendiente: mutacion.isPending };
}

/** Los errores de un formulario y el número de intento, para volver a enfocar el resumen. */
export function useFormulario() {
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);
  /** `true` si no hay errores. Las claves de `valores` y `reglas` son los `id` de los campos. */
  const revisar = (
    valores: Record<string, string>,
    reglas: Record<string, Regla[]>,
    extra: Errores = {},
  ) => {
    const encontrados = { ...validar(valores, reglas), ...extra };
    setErrores(encontrados);
    setIntento((n) => n + 1);
    return Object.keys(encontrados).length === 0;
  };
  return { errores, intento, revisar, limpiar: () => setErrores({}) };
}

/** Los datos sin la referencia al `<form>`, que solo sirve para vaciarlo tras guardar. */
export function sinFormulario<T extends { form: HTMLFormElement }>(datos: T): Omit<T, 'form'> {
  const copia: Partial<T> = { ...datos };
  delete copia.form;
  return copia as Omit<T, 'form'>;
}
