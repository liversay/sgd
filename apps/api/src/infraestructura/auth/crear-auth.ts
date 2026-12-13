// Configuración de Better Auth (Spec «Mecanismo»; docs/06 §2 y §8.4). Cada opción no obvia está
// verificada contra better-auth 1.7 y tiene su prueba de integración.
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { Parametros, Reloj } from '../../aplicacion/autenticacion/puertos.js';
import type { Bitacora, UnidadDeTrabajo } from '../../aplicacion/bitacora/puertos.js';
import type { ConfigAuth } from '../config.js';
import type { Conexion } from '../db/conexion.js';
import { account, rateLimit, session, user, verification } from '../db/esquema.js';
import { uuidV7 } from '../id/uuid-v7.js';
import { crearHooksBloqueo } from './hooks-bloqueo.js';
import { describirSinDatos, sinParametros } from './registro-sin-datos.js';
import { RepositorioUsuariosDrizzle } from './repositorio-usuarios.js';

/**
 * Rutas de Better Auth 1.7.30 que la SPA no usa: solo quedan `sign-in/email`, `sign-out` y
 * `get-session`. Better Auth compara la ruta exacta; las que llevan parámetro (`/callback/:id`,
 * `/reset-password/:token`) las corta además la lista blanca de `presentacion/rutas/auth.ts`.
 */
export const RUTAS_DESACTIVADAS = [
  '/account-info',
  '/change-email',
  '/change-password',
  '/delete-user',
  '/delete-user/callback',
  '/error',
  '/get-access-token',
  '/link-social',
  '/list-accounts',
  '/list-sessions',
  '/ok',
  '/refresh-token',
  '/request-password-reset',
  '/reset-password',
  '/revoke-other-sessions',
  '/revoke-session',
  '/revoke-sessions',
  '/send-verification-email',
  '/sign-in/social',
  '/sign-up/email',
  '/unlink-account',
  '/update-session',
  '/update-user',
  '/verify-email',
  '/verify-password',
];

/** Cabecera interna con la IP del cliente; la fija el middleware `ipCliente`, nunca el cliente. */
export const CABECERA_IP_CLIENTE = 'x-sgd-ip-cliente';

export function crearAuth({
  db,
  parametros,
  reloj,
  unidadDeTrabajo,
  bitacora,
  config,
}: {
  db: Conexion;
  parametros: Parametros;
  reloj: Reloj;
  /** Sobre el mismo pool que `db`: el bloqueo y el inicio de sesión se registran con el cambio. */
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  /** `limiteActivo` (por defecto `true`) solo se apaga en pruebas que no son del límite. */
  config: ConfigAuth & { limiteActivo?: boolean };
}) {
  return betterAuth({
    baseURL: config.url,
    basePath: '/api/auth',
    secret: config.secreto,
    trustedOrigins: config.origenesConfiables,
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { user, session, account, verification, rateLimit },
    }),
    emailAndPassword: {
      enabled: true,
      // Solo da 400; la ruta además se quita con `disabledPaths` (404, CA-AUT-06).
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    // `/sign-up/email` incluida: `disableSignUp` solo da 400 y CA-AUT-06 pide 403 o 404.
    disabledPaths: RUTAS_DESACTIVADAS,
    // Los errores de Drizzle traen la consulta y sus parámetros (correo, token de sesión).
    logger: { log: registrarSinDatos },
    // Sin esto, better-call escribe el error crudo (con la consulta y sus valores) en la consola:
    // un error que no es de la API se propaga y lo registra `presentacion/rutas/auth.ts`.
    onAPIError: { throw: true },
    // 8 horas, renovable como máximo cada hora. Sin caché de cookie: la sesión se consulta siempre
    // en la base, así una cookie de una sesión cerrada deja de valer al instante (CA-AUT-04).
    session: { expiresIn: 28_800, updateAge: 3_600, cookieCache: { enabled: false } },
    rateLimit: {
      // Por defecto Better Auth solo lo activa en producción.
      enabled: config.limiteActivo ?? true,
      storage: 'database',
      // Reemplaza la regla por defecto de /sign-in (3 cada 10 s): 5 por minuto por IP (§8.4).
      customRules: { '/sign-in/email': { window: 60, max: 5 } },
    },
    hooks: crearHooksBloqueo({
      usuarios: new RepositorioUsuariosDrizzle(db),
      parametros,
      reloj,
      unidadDeTrabajo,
      bitacora,
    }),
    advanced: {
      // Con NODE_ENV=test vendría en `true` y las pruebas no verían la comprobación de origen.
      disableOriginCheck: false,
      // docs/04 §1: ids uuid v7 (también el de `rate_limit`, que es uuid).
      database: { generateId: () => uuidV7() },
      // Better Auth solo lee la IP de cabeceras: la de esta la pone el servidor (ip-cliente.ts).
      ipAddress: { ipAddressHeaders: [CABECERA_IP_CLIENTE] },
    },
  });
}

export type Auth = ReturnType<typeof crearAuth>;

/** Escribe el registro de Better Auth sin los parámetros de las consultas ni objetos con datos. */
function registrarSinDatos(nivel: string, mensaje: string, ...args: unknown[]): void {
  if (nivel === 'debug' || nivel === 'info') return;
  const escribir = nivel === 'error' ? console.error : console.warn;
  escribir(`[Better Auth] ${sinParametros(mensaje)}`, ...args.map(describirSinDatos));
}
