import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { cerrarSesion, consultarSesion, iniciarSesion, type Perfil } from '@/lib/auth-api';
import { marcarActividad, olvidarActividad } from './useInactividad';

const CLAVE_SESION = ['sesion'];

/** Descarta todo lo consultado con la sesión anterior. */
function olvidarDatos(cliente: QueryClient) {
  cliente.getMutationCache().clear();
  cliente.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== CLAVE_SESION[0] });
}

/** `data` es el perfil, o `null` si no hay sesión (`GET /api/v1/sesion`). */
export function useSesion() {
  const cliente = useQueryClient();
  return useQuery({
    queryKey: CLAVE_SESION,
    queryFn: async () => {
      const perfil = await consultarSesion();
      const anterior = cliente.getQueryData<Perfil | null>(CLAVE_SESION);
      // Sesión terminada (vencida o revocada) o de otra persona: lo consultado antes ya no vale.
      if (!perfil || (anterior && anterior.id !== perfil.id)) olvidarDatos(cliente);
      return perfil;
    },
    retry: false,
    // Siempre vencida: cada vuelta a la pestaña comprueba que la sesión siga valiendo (BR-61).
    staleTime: 0,
    // El servidor puede estar en la red local: sin esto, el navegador sin internet pausa la consulta.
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
      marcarActividad();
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
      olvidarActividad();
      olvidarDatos(cliente);
      cliente.setQueryData(CLAVE_SESION, null);
    },
  });
}
