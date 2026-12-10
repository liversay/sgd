// Configuración mínima que lee la CLI de Better Auth (`auth generate`) para producir el esquema de
// Drizzle. No lee variables de entorno ni abre conexiones: la CLI solo necesita saber qué tablas
// y campos existen. La configuración real de la API se arma con las variables de entorno.
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';

export const auth = betterAuth({
  baseURL: 'http://localhost:3000',
  secret: 'solo-para-generar-el-esquema-no-es-un-secreto-real',
  database: drizzleAdapter({}, { provider: 'pg' }),
  emailAndPassword: { enabled: true },
  rateLimit: { enabled: true, storage: 'database' },
});
