import { MutationCache, QueryClient } from '@tanstack/react-query';
import { ErrorApi, esEdicionConcurrente } from './seguridad-api';

/** Cuánto se considera vigente una respuesta: volver a una sección no la pide de nuevo. */
export const VIGENCIA_MS = 30_000;
/** Reintentos de una consulta que falla por la red o por un error del servidor (5xx). */
export const REINTENTOS = 2;

/** Un 4xx (sin sesión, sin permiso, no existe, datos inválidos) no se arregla reintentando. */
export function debeReintentar(intentos: number, error: unknown): boolean {
  if (error instanceof ErrorApi && error.estado < 500) return false;
  return intentos < REINTENTOS;
}

/**
 * Cliente de TanStack Query de la SPA.
 *
 * - Las respuestas valen {@link VIGENCIA_MS}: cambiar de sección y volver no repite las peticiones.
 * - Toda edición que se guarda marca como vencidas todas las consultas, así ninguna pantalla
 *   muestra datos anteriores al cambio aunque su clave no sea la que la edición invalida.
 * - Si una edición choca con la de otra persona (412, docs/05 §2.1), también recarga los datos
 *   que hay en pantalla: así la siguiente edición ya lleva la versión vigente. Cada pantalla
 *   muestra el mensaje del error, como con cualquier otro fallo.
 */
export function crearClienteConsultas(): QueryClient {
  const cliente: QueryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: VIGENCIA_MS, retry: debeReintentar } },
    mutationCache: new MutationCache({
      onSuccess: () => void cliente.invalidateQueries(),
      onError: (error) => {
        if (esEdicionConcurrente(error)) void cliente.invalidateQueries();
      },
    }),
  });
  return cliente;
}
