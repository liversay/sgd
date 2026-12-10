import { describe, expect, it } from 'vitest';
import { leerConfig, leerDatosAdministrador, leerUrlMigraciones } from './config.js';

const SECRETO = 'secreto-de-prueba-de-al-menos-32-caracteres';

const entornoApi = {
  PORT: '8080',
  DATABASE_URL: 'postgres://sgd_app:secreto-app@db:5432/sgd',
  BETTER_AUTH_SECRET: SECRETO,
  BETTER_AUTH_URL: 'http://localhost:3000',
  TRUSTED_ORIGINS: 'http://localhost:3000',
};
const entornoMigraciones = {
  DATABASE_URL_MIGRACIONES: 'postgres://sgd_owner:secreto-owner@db:5432/sgd',
};

function errorDe(leer: () => unknown): Error {
  try {
    leer();
  } catch (causa) {
    return causa as Error;
  }
  throw new Error('no falló');
}

describe('leerConfig', () => {
  it('TEC: la API arranca sin la credencial del dueño de la base', () => {
    expect(leerConfig(entornoApi)).toEqual({
      puerto: 8080,
      databaseUrl: entornoApi.DATABASE_URL,
      dirEstaticos: undefined,
      auth: {
        secreto: SECRETO,
        url: 'http://localhost:3000',
        origenesConfiables: ['http://localhost:3000'],
      },
      confiarEnProxy: false,
    });
  });

  it('TEC: no devuelve la credencial del dueño aunque esté en el entorno', () => {
    const config = leerConfig({ ...entornoApi, ...entornoMigraciones });

    expect(JSON.stringify(config)).not.toContain('sgd_owner');
  });

  it('TEC: usa el puerto 3000 si no hay PORT', () => {
    expect(leerConfig({ ...entornoApi, PORT: undefined }).puerto).toBe(3000);
  });

  it('TEC: toma la carpeta de la SPA de DIR_ESTATICOS', () => {
    expect(leerConfig({ ...entornoApi, DIR_ESTATICOS: '/app/web' }).dirEstaticos).toBe('/app/web');
  });

  it.each([undefined, ''])('TEC: sin DIR_ESTATICOS (%j) no sirve la SPA', (valor) => {
    expect(leerConfig({ ...entornoApi, DIR_ESTATICOS: valor }).dirEstaticos).toBeUndefined();
  });

  it('TEC: falla nombrando DATABASE_URL si falta', () => {
    expect(() => leerConfig({ ...entornoApi, DATABASE_URL: undefined })).toThrow(
      'Falta la variable de entorno DATABASE_URL',
    );
  });

  it('TEC: lee varios orígenes de confianza separados por comas', () => {
    const config = leerConfig({
      ...entornoApi,
      TRUSTED_ORIGINS: 'http://localhost:3000, https://sgd.example.org',
    });

    expect(config.auth.origenesConfiables).toEqual([
      'http://localhost:3000',
      'https://sgd.example.org',
    ]);
  });

  it.each([
    ['true', true],
    ['false', false],
    [undefined, false],
    ['', false],
  ])('TEC: TRUST_PROXY=%j confía en el proxy: %s', (valor, esperado) => {
    expect(leerConfig({ ...entornoApi, TRUST_PROXY: valor }).confiarEnProxy).toBe(esperado);
  });

  it.each(['BETTER_AUTH_SECRET', 'BETTER_AUTH_URL', 'TRUSTED_ORIGINS'])(
    'TEC: falla nombrando %s si falta',
    (variable) => {
      expect(() => leerConfig({ ...entornoApi, [variable]: undefined })).toThrow(
        `Falta la variable de entorno ${variable}`,
      );
    },
  );

  it.each([
    ['DATABASE_URL', 'sgd_app:secreto-app'],
    ['PORT', 'secreto'],
    ['PORT', '70000'],
    ['BETTER_AUTH_SECRET', 'secreto-corto-de-31-caracteres!'],
    ['BETTER_AUTH_URL', 'ftp://secreto.example.org'],
    ['BETTER_AUTH_URL', 'secreto'],
    ['TRUSTED_ORIGINS', 'http://localhost:3000,secreto'],
    ['TRUSTED_ORIGINS', 'http://localhost:3000/ruta-secreta'],
    ['TRUSTED_ORIGINS', ' , '],
    ['TRUST_PROXY', 'secreto'],
  ])('TEC: falla nombrando %s si no es válida, sin imprimir el valor', (variable, valor) => {
    const error = errorDe(() => leerConfig({ ...entornoApi, [variable]: valor }));

    expect(error.message).toContain(`La variable de entorno ${variable} no es válida`);
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(valor);
  });
});

describe('leerUrlMigraciones', () => {
  it('TEC: solo necesita DATABASE_URL_MIGRACIONES', () => {
    expect(leerUrlMigraciones(entornoMigraciones)).toBe(
      entornoMigraciones.DATABASE_URL_MIGRACIONES,
    );
  });

  it('TEC: falla nombrando DATABASE_URL_MIGRACIONES si falta', () => {
    expect(() => leerUrlMigraciones(entornoApi)).toThrow(
      'Falta la variable de entorno DATABASE_URL_MIGRACIONES',
    );
  });

  it('TEC: no imprime el valor de una URL de migraciones no válida', () => {
    const valor = 'http://sgd_owner:secreto-owner@db/sgd';

    const error = errorDe(() => leerUrlMigraciones({ DATABASE_URL_MIGRACIONES: valor }));

    expect(error.message).toBe('La variable de entorno DATABASE_URL_MIGRACIONES no es válida');
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain('secreto');
  });
});

describe('leerDatosAdministrador', () => {
  const completo = {
    ADMIN_EMAIL: 'admin@sgd.test',
    ADMIN_NOMBRE: 'Administradora Inicial',
    ADMIN_PASSWORD: 'contraseña-ficticia',
  };

  it('TEC: devuelve los datos si las tres variables ADMIN_* están definidas', () => {
    expect(leerDatosAdministrador(completo)).toEqual({
      datos: {
        email: 'admin@sgd.test',
        nombre: 'Administradora Inicial',
        password: 'contraseña-ficticia',
      },
    });
  });

  it('TEC: nombra las variables ADMIN_* que faltan o están vacías', () => {
    const env = { ...completo, ADMIN_NOMBRE: '', ADMIN_PASSWORD: undefined };

    expect(leerDatosAdministrador(env)).toEqual({ faltan: ['ADMIN_NOMBRE', 'ADMIN_PASSWORD'] });
  });
});
