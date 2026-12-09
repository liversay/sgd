// Los errores nombran la variable y nunca imprimen su valor (docs/06-seguridad-rbac.md §8.6).
export function leerConfig(env: NodeJS.ProcessEnv): {
  puerto: number;
  databaseUrl: string;
  dirEstaticos: string | undefined;
} {
  return {
    puerto: leerPuerto(env.PORT),
    databaseUrl: leerUrlPostgres(env, 'DATABASE_URL'),
    // Carpeta de la SPA compilada; sin ella la API no sirve estáticos (en desarrollo, Vite).
    dirEstaticos: env.DIR_ESTATICOS || undefined,
  };
}

/** Solo para las migraciones: la API en ejecución no usa el usuario dueño (06 §8.7). */
export function leerUrlMigraciones(env: NodeJS.ProcessEnv): string {
  return leerUrlPostgres(env, 'DATABASE_URL_MIGRACIONES');
}

function leerPuerto(valor: string | undefined): number {
  if (!valor) return 3000;
  const puerto = Number(valor);
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw noValida('PORT');
  return puerto;
}

function leerUrlPostgres(env: NodeJS.ProcessEnv, variable: string): string {
  const valor = env[variable];
  if (!valor) throw new Error(`Falta la variable de entorno ${variable}`);
  // Una URL mal formada haría fallar a `pg` con un error que la incluye, contraseña y todo.
  if (!URL.canParse(valor) || !/^postgres(ql)?:$/.test(new URL(valor).protocol)) {
    throw noValida(variable);
  }
  return valor;
}

function noValida(variable: string): Error {
  return new Error(`La variable de entorno ${variable} no es válida`);
}
