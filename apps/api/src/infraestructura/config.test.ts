import { describe, expect, it } from 'vitest';
import { leerConfig } from './config.js';

const entorno = {
  PORT: '8080',
  DATABASE_URL: 'postgres://sgd_app:secreto-app@db:5432/sgd',
  DATABASE_MIGRATION_URL: 'postgres://sgd_owner:secreto-owner@db:5432/sgd',
};

describe('leerConfig', () => {
  it('CA-INF-01: lee el puerto y las dos conexiones', () => {
    expect(leerConfig(entorno)).toEqual({
      puerto: 8080,
      databaseUrl: entorno.DATABASE_URL,
      databaseMigrationUrl: entorno.DATABASE_MIGRATION_URL,
    });
  });

  it('CA-INF-01: usa el puerto 3000 si no hay PORT', () => {
    expect(leerConfig({ ...entorno, PORT: undefined }).puerto).toBe(3000);
  });

  it.each(['DATABASE_URL', 'DATABASE_MIGRATION_URL'])(
    'CA-INF-01: falla nombrando %s si falta, sin imprimir valores',
    (variable) => {
      const leer = () => leerConfig({ ...entorno, [variable]: undefined });

      expect(leer).toThrow(`Falta la variable de entorno ${variable}`);
      expect(leer).not.toThrow(/secreto/);
    },
  );

  it.each([
    ['DATABASE_URL', 'sgd_app:secreto-app'],
    ['DATABASE_MIGRATION_URL', 'http://sgd_owner:secreto-owner@db/sgd'],
    ['PORT', 'secreto'],
    ['PORT', '70000'],
  ])('CA-INF-01: falla nombrando %s si no es válida, sin imprimir el valor', (variable, valor) => {
    let error = new Error('no falló');
    try {
      leerConfig({ ...entorno, [variable]: valor });
    } catch (causa) {
      error = causa as Error;
    }

    expect(error.message).toContain(`La variable de entorno ${variable} no es válida`);
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(valor);
  });
});
