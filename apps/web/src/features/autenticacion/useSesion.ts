import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { cerrarSesion, consultarSesion, iniciarSesion } from '@/lib/auth-api';

const CLAVE_SESION = ['sesion'];

/** Descarta todo lo consultado con la sesión anterior. */
function olvidarDatos(cliente: QueryClient) {
  cliente.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== CLAVE_SESION[0] });
}

/** `data` es el perfil, o `null` si no hay sesión (`GET /api/v1/sesion`). */
export function useSesion() {
  return useQuery({
    queryKey: CLAVE_SESION,
    queryFn: consultarSesion,
    retry: false,
    // El servidor puede estar en la red local: ver EstadoSistema.
    networkMode: 'always',
  });
}

export function useIniciarSesion() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: iniciarSesion,
    networkMode: 'always',
    // Las variables llevan la contraseña: no se quedan en la caché.
    gcTime: 0,
    onSuccess: () => {
      olvidarDatos(cliente);
      return cliente.resetQueries({ queryKey: CLAVE_SESION });
    },
  });
}

export function useCerrarSesion() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: cerrarSesion,
    networkMode: 'always',
    onSuccess: async () => {
      // Una consulta en vuelo no debe volver a llenar la caché.
      await cliente.cancelQueries();
      cliente.getMutationCache().clear();
      olvidarDatos(cliente);
      cliente.setQueryData(CLAVE_SESION, null);
    },
  });
}
