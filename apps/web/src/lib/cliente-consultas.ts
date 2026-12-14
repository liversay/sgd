import { MutationCache, QueryClient } from '@tanstack/react-query';
import { esEdicionConcurrente } from './seguridad-api';

/**
 * Cliente de TanStack Query de la SPA. Si una edición choca con la de otra persona (412,
 * docs/05 §2.1), recarga los datos que hay en pantalla: así la siguiente edición ya lleva la
 * versión vigente. Cada pantalla muestra el mensaje del error, como con cualquier otro fallo.
 */
export function crearClienteConsultas(): QueryClient {
  const cliente: QueryClient = new QueryClient({
    mutationCache: new MutationCache({
      onError: (error) => {
        if (esEdicionConcurrente(error)) void cliente.invalidateQueries();
      },
    }),
  });
  return cliente;
}
