import { beforeEach, describe, expect, it } from 'vitest';
import { ParametrosEnMemoria } from '../../../test/falsos/parametros-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { RepositorioUsuariosEnMemoria } from '../../../test/falsos/repositorio-usuarios-en-memoria.js';
import { normalizarEmail, registrarInicioCorrecto, reservarIntento } from './inicio-sesion.js';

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

describe('reservarIntento', () => {
  it('BR-61: un correo inexistente sigue (el fallo genérico lo da la autenticación)', async () => {
    await expect(reservarIntento(deps, 'nadie@sgd.test')).resolves.toBe(true);
  });

  it('BR-64: reserva el intento contándolo como fallo antes de verificar la contraseña', async () => {
    await expect(reservarIntento(deps, ANA)).resolves.toBe(true);

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 1, bloqueadoHasta: null });
  });

  it('BR-61: un usuario sin perfil no puede', async () => {
    usuarios.agregar({ usuarioId: 'beto', email: 'beto@sgd.test', perfil: null });

    await expect(reservarIntento(deps, 'beto@sgd.test')).resolves.toBe(false);
  });

  it('BR-61: un usuario inactivo no puede y no se le cuenta el intento', async () => {
    usuarios.agregar({
      usuarioId: 'ciro',
      email: 'ciro@sgd.test',
      perfil: { activo: false, estado: { intentosFallidos: 0, bloqueadoHasta: null } },
    });

    await expect(reservarIntento(deps, 'ciro@sgd.test')).resolves.toBe(false);
    expect(usuarios.estado('ciro')).toEqual({ intentosFallidos: 0, bloqueadoHasta: null });
  });

  it('BR-64: el quinto intento se permite y deja la cuenta bloqueada hasta las 10:15', async () => {
    for (let i = 0; i < 5; i++) await expect(reservarIntento(deps, ANA)).resolves.toBe(true);

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 5, bloqueadoHasta: hora('10:15') });
  });

  it('BR-64: avisa con el id solo en el intento que bloquea, y espera a que termine', async () => {
    const avisos: string[] = [];
    const alBloquear = async (usuarioId: string) => {
      await Promise.resolve();
      avisos.push(usuarioId);
    };

    for (let i = 0; i < 4; i++) await reservarIntento(deps, ANA, alBloquear);
    expect(avisos).toEqual([]);
    await reservarIntento(deps, ANA, alBloquear);
    expect(avisos).toEqual(['ana']);
    await reservarIntento(deps, ANA, alBloquear);

    expect(avisos).toEqual(['ana']);
  });

  it('BR-64: con el bloqueo vigente no reserva ni mueve el bloqueo; al vencer, cuenta desde 1', async () => {
    for (let i = 0; i < 5; i++) await reservarIntento(deps, ANA);

    reloj.fijar(hora('10:10'));
    await expect(reservarIntento(deps, ANA)).resolves.toBe(false);
    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 5, bloqueadoHasta: hora('10:15') });

    reloj.fijar(hora('10:16'));
    await expect(reservarIntento(deps, ANA)).resolves.toBe(true);
    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 1, bloqueadoHasta: null });
  });

  it('BR-90: usa los parámetros del puerto', async () => {
    deps.parametros = new ParametrosEnMemoria({ loginMaxIntentos: 2, loginBloqueoMinutos: 30 });

    await reservarIntento(deps, ANA);
    await reservarIntento(deps, ANA);

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 2, bloqueadoHasta: hora('10:30') });
    await expect(reservarIntento(deps, ANA)).resolves.toBe(false);
  });

  it('BR-64: si otro intento gana la carrera, vuelve a leer y no pierde ninguno', async () => {
    usuarios.cambiosConcurrentes.push((e) => ({ ...e, intentosFallidos: e.intentosFallidos + 1 }));

    await expect(reservarIntento(deps, ANA)).resolves.toBe(true);

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 2, bloqueadoHasta: null });
  });

  it('BR-64: si la carrera termina en bloqueo, rechaza sin mover el bloqueo ni pasar el contador', async () => {
    usuarios.cambiosConcurrentes.push(() => ({
      intentosFallidos: 5,
      bloqueadoHasta: hora('10:15'),
    }));
    reloj.fijar(hora('10:01'));

    await expect(reservarIntento(deps, ANA)).resolves.toBe(false);
    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 5, bloqueadoHasta: hora('10:15') });
  });

  it('TEC: si la comparación nunca acierta, falla en vez de repetir sin fin', async () => {
    for (let i = 0; i < 1000; i++) {
      usuarios.cambiosConcurrentes.push((e) => ({
        ...e,
        intentosFallidos: e.intentosFallidos + 1,
      }));
    }

    await expect(reservarIntento(deps, ANA)).rejects.toThrow('contador');
  });
});

describe('registrarInicioCorrecto', () => {
  it('BR-64: reinicia el contador', async () => {
    await reservarIntento(deps, ANA);
    await reservarIntento(deps, ANA);

    await registrarInicioCorrecto(deps, ANA);

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 0, bloqueadoHasta: null });
  });

  it('BR-64: tolera una carrera y un correo inexistente', async () => {
    await reservarIntento(deps, ANA);
    usuarios.cambiosConcurrentes.push((e) => ({ ...e, intentosFallidos: 3 }));

    await registrarInicioCorrecto(deps, ANA);
    await registrarInicioCorrecto(deps, 'nadie@sgd.test');

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 0, bloqueadoHasta: null });
  });
});
