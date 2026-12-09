import { beforeEach, describe, expect, it } from 'vitest';
import { ParametrosEnMemoria } from '../../../test/falsos/parametros-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { RepositorioUsuariosEnMemoria } from '../../../test/falsos/repositorio-usuarios-en-memoria.js';
import {
  normalizarEmail,
  puedeIntentarInicio,
  registrarFalloDeInicio,
  registrarInicioCorrecto,
} from './inicio-sesion.js';

const hora = (hhmm: string) => new Date(`2026-12-14T${hhmm}:00Z`);
const ANA = 'ana@sgd.test';

let usuarios: RepositorioUsuariosEnMemoria;
let reloj: RelojFalso;
let deps: {
  usuarios: RepositorioUsuariosEnMemoria;
  parametros: ParametrosEnMemoria;
  reloj: RelojFalso;
};

beforeEach(() => {
  usuarios = new RepositorioUsuariosEnMemoria();
  reloj = new RelojFalso(hora('10:00'));
  deps = { usuarios, parametros: new ParametrosEnMemoria(), reloj };
  usuarios.agregar({
    usuarioId: 'ana',
    email: ANA,
    perfil: { activo: true, estado: { intentosFallidos: 0, bloqueadoHasta: null } },
  });
});

describe('normalizarEmail', () => {
  it('BR-64: quita los espacios de los extremos y pasa a minúsculas', () => {
    expect(normalizarEmail('  Ana@SGD.Test \t')).toBe(ANA);
  });
});

describe('puedeIntentarInicio', () => {
  it('BR-61: un correo inexistente sigue (el fallo genérico lo da la autenticación)', async () => {
    await expect(puedeIntentarInicio(deps, 'nadie@sgd.test')).resolves.toBe(true);
  });

  it('BR-61: un usuario activo sin bloqueo puede intentar', async () => {
    await expect(puedeIntentarInicio(deps, ANA)).resolves.toBe(true);
  });

  it('BR-61: un usuario sin perfil no puede', async () => {
    usuarios.agregar({ usuarioId: 'beto', email: 'beto@sgd.test', perfil: null });

    await expect(puedeIntentarInicio(deps, 'beto@sgd.test')).resolves.toBe(false);
  });

  it('BR-61: un usuario inactivo no puede', async () => {
    usuarios.agregar({
      usuarioId: 'ciro',
      email: 'ciro@sgd.test',
      perfil: { activo: false, estado: { intentosFallidos: 0, bloqueadoHasta: null } },
    });

    await expect(puedeIntentarInicio(deps, 'ciro@sgd.test')).resolves.toBe(false);
  });

  it('BR-64: con el bloqueo vigente no puede; al vencer, sí', async () => {
    usuarios.agregar({
      usuarioId: 'ana',
      email: ANA,
      perfil: { activo: true, estado: { intentosFallidos: 5, bloqueadoHasta: hora('10:15') } },
    });

    reloj.fijar(hora('10:10'));
    await expect(puedeIntentarInicio(deps, ANA)).resolves.toBe(false);
    reloj.fijar(hora('10:16'));
    await expect(puedeIntentarInicio(deps, ANA)).resolves.toBe(true);
  });
});

describe('registrarFalloDeInicio', () => {
  it('BR-64: el quinto fallo bloquea hasta las 10:15', async () => {
    for (let i = 0; i < 4; i++) {
      await expect(registrarFalloDeInicio(deps, ANA)).resolves.toEqual({ seBloqueo: false });
    }

    await expect(registrarFalloDeInicio(deps, ANA)).resolves.toEqual({ seBloqueo: true });
    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 5, bloqueadoHasta: hora('10:15') });
  });

  it('BR-90: usa los parámetros del puerto', async () => {
    deps.parametros = new ParametrosEnMemoria({ loginMaxIntentos: 2, loginBloqueoMinutos: 30 });

    await registrarFalloDeInicio(deps, ANA);
    await registrarFalloDeInicio(deps, ANA);

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 2, bloqueadoHasta: hora('10:30') });
  });

  it('BR-64: un correo inexistente o sin perfil no hace nada', async () => {
    usuarios.agregar({ usuarioId: 'beto', email: 'beto@sgd.test', perfil: null });

    await expect(registrarFalloDeInicio(deps, 'nadie@sgd.test')).resolves.toEqual({
      seBloqueo: false,
    });
    await expect(registrarFalloDeInicio(deps, 'beto@sgd.test')).resolves.toEqual({
      seBloqueo: false,
    });
  });

  it('BR-64: si otro fallo gana la carrera, vuelve a leer y no pierde ninguno', async () => {
    usuarios.cambiosConcurrentes.push((e) => ({ ...e, intentosFallidos: e.intentosFallidos + 1 }));

    await registrarFalloDeInicio(deps, ANA);

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 2, bloqueadoHasta: null });
  });

  it('BR-64: si la carrera termina en bloqueo, no lo mueve ni pasa el contador', async () => {
    usuarios.cambiosConcurrentes.push(() => ({
      intentosFallidos: 5,
      bloqueadoHasta: hora('10:15'),
    }));
    reloj.fijar(hora('10:01'));

    await expect(registrarFalloDeInicio(deps, ANA)).resolves.toEqual({ seBloqueo: false });
    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 5, bloqueadoHasta: hora('10:15') });
  });

  it('TEC: si la comparación nunca acierta, falla en vez de repetir sin fin', async () => {
    for (let i = 0; i < 1000; i++) {
      usuarios.cambiosConcurrentes.push((e) => ({
        ...e,
        intentosFallidos: e.intentosFallidos + 1,
      }));
    }

    await expect(registrarFalloDeInicio(deps, ANA)).rejects.toThrow('contador');
  });
});

describe('registrarInicioCorrecto', () => {
  it('BR-64: reinicia el contador', async () => {
    await registrarFalloDeInicio(deps, ANA);
    await registrarFalloDeInicio(deps, ANA);

    await registrarInicioCorrecto(deps, ANA);

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 0, bloqueadoHasta: null });
  });

  it('BR-64: tolera una carrera y un correo inexistente', async () => {
    await registrarFalloDeInicio(deps, ANA);
    usuarios.cambiosConcurrentes.push((e) => ({ ...e, intentosFallidos: 3 }));

    await registrarInicioCorrecto(deps, ANA);
    await registrarInicioCorrecto(deps, 'nadie@sgd.test');

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 0, bloqueadoHasta: null });
  });
});
