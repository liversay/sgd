// Los errores nombran la variable y nunca imprimen su valor (docs/06-seguridad-rbac.md §8.6).
export function leerConfig(env: NodeJS.ProcessEnv): {
  puerto: number;
  databaseUrl: string;
  dirEstaticos: string | undefined;
  auth: ConfigAuth;
  confiarEnProxy: boolean;
} {
  return {
    puerto: leerPuerto(env.PORT),
    databaseUrl: leerUrlPostgres(env, 'DATABASE_URL'),
    // Carpeta de la SPA compilada; sin ella la API no sirve estáticos (en desarrollo, Vite).
    dirEstaticos: env.DIR_ESTATICOS || undefined,
    auth: {
      secreto: leerSecreto(env),
      url: leerUrlHttp(env, 'BETTER_AUTH_URL'),
      origenesConfiables: leerOrigenes(env),
    },
    // Solo con un proxy inverso de confianza delante: la IP del cliente sale de X-Forwarded-For.
    confiarEnProxy: leerBooleano(env, 'TRUST_PROXY'),
  };
}

export type ConfigAuth = {
  /** Firma las cookies de sesión (BETTER_AUTH_SECRET, 32 caracteres o más). */
  secreto: string;
  /** URL pública de la API (BETTER_AUTH_URL). */
  url: string;
  /** Orígenes de confianza para CSRF (TRUSTED_ORIGINS, separados por comas). */
  origenesConfiables: string[];
};

/** Solo para las migraciones: la API en ejecución no usa el usuario dueño (06 §8.7). */
export function leerUrlMigraciones(env: NodeJS.ProcessEnv): string {
  return leerUrlPostgres(env, 'DATABASE_URL_MIGRACIONES');
}

/**
 * Datos del primer administrador (06 §8.6), o las variables que faltan. Solo los usa el seed, que
 * se omite si no están las tres; su contenido lo valida el propio seed.
 */
export function leerDatosAdministrador(
  env: NodeJS.ProcessEnv,
): { datos: { email: string; nombre: string; password: string } } | { faltan: string[] } {
  const { ADMIN_EMAIL: email, ADMIN_NOMBRE: nombre, ADMIN_PASSWORD: password } = env;
  if (email && nombre && password) return { datos: { email, nombre, password } };
  return {
    faltan: ['ADMIN_EMAIL', 'ADMIN_NOMBRE', 'ADMIN_PASSWORD'].filter((variable) => !env[variable]),
  };
}

function leerPuerto(valor: string | undefined): number {
  if (!valor) return 3000;
  const puerto = Number(valor);
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw noValida('PORT');
  return puerto;
}

function leerUrlPostgres(env: NodeJS.ProcessEnv, variable: string): string {
  const valor = obligatoria(env, variable);
  // Una URL mal formada haría fallar a `pg` con un error que la incluye, contraseña y todo.
  if (!URL.canParse(valor) || !/^postgres(ql)?:$/.test(new URL(valor).protocol)) {
    throw noValida(variable);
  }
  return valor;
}

function obligatoria(env: NodeJS.ProcessEnv, variable: string): string {
  const valor = env[variable];
  if (!valor) throw new Error(`Falta la variable de entorno ${variable}`);
  return valor;
}

function leerSecreto(env: NodeJS.ProcessEnv): string {
  const valor = obligatoria(env, 'BETTER_AUTH_SECRET');
  if (valor.length < 32) throw noValida('BETTER_AUTH_SECRET');
  return valor;
}

function esUrlHttp(valor: string): boolean {
  return URL.canParse(valor) && /^https?:$/.test(new URL(valor).protocol);
}

function leerUrlHttp(env: NodeJS.ProcessEnv, variable: string): string {
  const valor = obligatoria(env, variable);
  if (!esUrlHttp(valor)) throw noValida(variable);
  return valor;
}

function leerOrigenes(env: NodeJS.ProcessEnv): string[] {
  const origenes = obligatoria(env, 'TRUSTED_ORIGINS')
    .split(',')
    .map((origen) => origen.trim())
    .filter(Boolean);
  // Un origen es esquema, host y puerto: con ruta no coincidiría nunca con la cabecera Origin.
  const valido = (origen: string) => esUrlHttp(origen) && new URL(origen).origin === origen;
  if (!origenes.length || !origenes.every(valido)) throw noValida('TRUSTED_ORIGINS');
  return origenes;
}

function leerBooleano(env: NodeJS.ProcessEnv, variable: string): boolean {
  const valor = env[variable];
  if (!valor || valor === 'false') return false;
  if (valor === 'true') return true;
  throw noValida(variable);
}

function noValida(variable: string): Error {
  return new Error(`La variable de entorno ${variable} no es válida`);
}
