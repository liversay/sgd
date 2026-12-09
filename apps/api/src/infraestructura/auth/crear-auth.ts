// Configuración de Better Auth (Spec «Mecanismo»; docs/06 §2 y §8.4). Cada opción no obvia está
// verificada contra better-auth 1.7 y tiene su prueba de integración.
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { Parametros, Reloj } from '../../aplicacion/autenticacion/puertos.js';
import type { ConfigAuth } from '../config.js';
import type { Conexion } from '../db/conexion.js';
import { account, rateLimit, session, user, verification } from '../db/esquema.js';
import { uuidV7 } from '../id/uuid-v7.js';
import { crearHooksBloqueo } from './hooks-bloqueo.js';
import { RepositorioUsuariosDrizzle } from './repositorio-usuarios.js';

/** Cabecera interna con la IP del cliente; la fija el middleware `ipCliente`, nunca el cliente. */
export const CABECERA_IP_CLIENTE = 'x-sgd-ip-cliente';

export function crearAuth({
  db,
  parametros,
  reloj,
  config,
}: {
  db: Conexion;
  parametros: Parametros;
  reloj: Reloj;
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
    disabledPaths: ['/sign-up/email'],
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
    hooks: crearHooksBloqueo({ usuarios: new RepositorioUsuariosDrizzle(db), parametros, reloj }),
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
