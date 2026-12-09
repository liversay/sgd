import { describe, expect, it } from 'vitest';
import { leerConfig, leerUrlMigraciones } from './config.js';

const entornoApi = {
  PORT: '8080',
  DATABASE_URL: 'postgres://sgd_app:secreto-app@db:5432/sgd',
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
  it('CA-INF-01: la API arranca sin la credencial del dueño de la base', () => {
    expect(leerConfig(entornoApi)).toEqual({
      puerto: 8080,
      databaseUrl: entornoApi.DATABASE_URL,
    });
  });

  it('CA-INF-01: no devuelve la credencial del dueño aunque esté en el entorno', () => {
    const config = leerConfig({ ...entornoApi, ...entornoMigraciones });

    expect(JSON.stringify(config)).not.toContain('sgd_owner');
  });

  it('CA-INF-01: usa el puerto 3000 si no hay PORT', () => {
    expect(leerConfig({ ...entornoApi, PORT: undefined }).puerto).toBe(3000);
  });

  it('CA-INF-01: toma la carpeta de la SPA de DIR_ESTATICOS', () => {
    expect(leerConfig({ ...entornoApi, DIR_ESTATICOS: '/app/web' }).dirEstaticos).toBe('/app/web');
  });

  it.each([undefined, ''])('CA-INF-01: sin DIR_ESTATICOS (%j) no sirve la SPA', (valor) => {
    expect(leerConfig({ ...entornoApi, DIR_ESTATICOS: valor }).dirEstaticos).toBeUndefined();
  });

  it('CA-INF-01: falla nombrando DATABASE_URL si falta', () => {
    expect(() => leerConfig({ ...entornoApi, DATABASE_URL: undefined })).toThrow(
      'Falta la variable de entorno DATABASE_URL',
    );
  });

  it.each([
    ['DATABASE_URL', 'sgd_app:secreto-app'],
    ['PORT', 'secreto'],
    ['PORT', '70000'],
  ])('CA-INF-01: falla nombrando %s si no es válida, sin imprimir el valor', (variable, valor) => {
    const error = errorDe(() => leerConfig({ ...entornoApi, [variable]: valor }));

    expect(error.message).toContain(`La variable de entorno ${variable} no es válida`);
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(valor);
  });
});

describe('leerUrlMigraciones', () => {
  it('CA-INF-01: solo necesita DATABASE_URL_MIGRACIONES', () => {
    expect(leerUrlMigraciones(entornoMigraciones)).toBe(
      entornoMigraciones.DATABASE_URL_MIGRACIONES,
    );
  });

  it('CA-INF-01: falla nombrando DATABASE_URL_MIGRACIONES si falta', () => {
    expect(() => leerUrlMigraciones(entornoApi)).toThrow(
      'Falta la variable de entorno DATABASE_URL_MIGRACIONES',
    );
  });

  it('CA-INF-01: no imprime el valor de una URL de migraciones no válida', () => {
    const valor = 'http://sgd_owner:secreto-owner@db/sgd';

    const error = errorDe(() => leerUrlMigraciones({ DATABASE_URL_MIGRACIONES: valor }));

    expect(error.message).toBe('La variable de entorno DATABASE_URL_MIGRACIONES no es válida');
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain('secreto');
  });
});
