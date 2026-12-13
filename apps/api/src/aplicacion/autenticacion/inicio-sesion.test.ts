import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { ParametrosEnMemoria } from '../../../test/falsos/parametros-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { RepositorioUsuariosEnMemoria } from '../../../test/falsos/repositorio-usuarios-en-memoria.js';
import type { ContextoAuditoria } from '../bitacora/puertos.js';
import {
  normalizarEmail,
  registrarInicioCorrecto as registrarInicioCorrectoCon,
  reservarIntento as reservarIntentoCon,
} from './inicio-sesion.js';

const hora = (hhmm: string) => new Date(`2026-12-14T${hhmm}:00Z`);
const ANA = 'ana@sgd.test';

const CONTEXTO: ContextoAuditoria = { ip: '203.0.113.7', userAgent: 'prueba', requestId: 'r-1' };
const SESION = { id: 'sesion-1', usuarioId: 'ana' };

let usuarios: RepositorioUsuariosEnMemoria;
let reloj: RelojFalso;
let bitacora: BitacoraEnMemoria;
let deps: {
  usuarios: RepositorioUsuariosEnMemoria;
  parametros: ParametrosEnMemoria;
  reloj: RelojFalso;
  unidadDeTrabajo: BitacoraEnMemoria;
  bitacora: BitacoraEnMemoria;
};

const reservarIntento = (
  d: typeof deps,
  email: string,
  alBloquear?: (usuarioId: string) => Promise<void> | void,
) => reservarIntentoCon(d, email, CONTEXTO, alBloquear);
const registrarInicioCorrecto = (d: typeof deps, sesion = SESION) =>
  registrarInicioCorrectoCon(d, CONTEXTO, sesion);
const acciones = () => bitacora.registros.map((r) => r.evento.accion);

beforeEach(() => {
  usuarios = new RepositorioUsuariosEnMemoria();
  reloj = new RelojFalso(hora('10:00'));
  bitacora = new BitacoraEnMemoria();
  deps = {
    usuarios,
    parametros: new ParametrosEnMemoria(),
    reloj,
    unidadDeTrabajo: bitacora,
    bitacora,
  };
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

    await registrarInicioCorrecto(deps);

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 0, bloqueadoHasta: null });
  });

  it('BR-64: tolera una carrera y un usuario sin perfil', async () => {
    await reservarIntento(deps, ANA);
    usuarios.cambiosConcurrentes.push((e) => ({ ...e, intentosFallidos: 3 }));

    await registrarInicioCorrecto(deps);
    await registrarInicioCorrecto(deps, { id: 'sesion-2', usuarioId: 'nadie' });

    expect(usuarios.estado('ana')).toEqual({ intentosFallidos: 0, bloqueadoHasta: null });
  });

  it('BR-70: registra sesion.iniciar con el usuario como actor, el id de la sesión y el contexto', async () => {
    await registrarInicioCorrecto(deps);

    expect(bitacora.registros).toEqual([
      {
        evento: {
          usuarioId: 'ana',
          accion: 'sesion.iniciar',
          entidad: 'session',
          entidadId: 'sesion-1',
        },
        contexto: CONTEXTO,
      },
    ]);
  });

  it('BR-63: si levanta un bloqueo vigente registra usuario.desbloquear antes de sesion.iniciar', async () => {
    for (let i = 0; i < 5; i++) await reservarIntento(deps, ANA);
    bitacora.registros.length = 0;

    await registrarInicioCorrecto(deps);

    expect(bitacora.registros).toEqual([
      {
        evento: {
          usuarioId: null,
          accion: 'usuario.desbloquear',
          entidad: 'usuario',
          entidadId: 'ana',
          antes: { intentos_fallidos: 5, bloqueado_hasta: '2026-12-14T10:15:00.000Z' },
          despues: { intentos_fallidos: 0, bloqueado_hasta: null },
        },
        contexto: CONTEXTO,
      },
      expect.objectContaining({ evento: expect.objectContaining({ accion: 'sesion.iniciar' }) }),
    ]);
  });

  it('BR-70: si el registro falla, el error sale y no queda ningún evento', async () => {
    bitacora.fallo = new Error('bitácora caída');

    await expect(registrarInicioCorrecto(deps)).rejects.toThrow('bitácora caída');
    expect(bitacora.registros).toEqual([]);
  });
});

describe('eventos del bloqueo (BR-63)', () => {
  it('BR-63: el intento que bloquea registra usuario.bloquear como evento del sistema', async () => {
    for (let i = 0; i < 4; i++) await reservarIntento(deps, ANA);
    expect(bitacora.registros).toEqual([]);

    await reservarIntento(deps, ANA);

    expect(bitacora.registros).toEqual([
      {
        evento: {
          usuarioId: null,
          accion: 'usuario.bloquear',
          entidad: 'usuario',
          entidadId: 'ana',
          antes: { intentos_fallidos: 4, bloqueado_hasta: null },
          despues: { intentos_fallidos: 5, bloqueado_hasta: '2026-12-14T10:15:00.000Z' },
        },
        contexto: CONTEXTO,
      },
    ]);
  });

  it('BR-63: un intento con el bloqueo vigente no registra nada', async () => {
    for (let i = 0; i < 5; i++) await reservarIntento(deps, ANA);
    reloj.fijar(hora('10:10'));

    await reservarIntento(deps, ANA);

    expect(acciones()).toEqual(['usuario.bloquear']);
  });

  it('BR-63: el primer intento tras vencer el bloqueo registra usuario.desbloquear', async () => {
    for (let i = 0; i < 5; i++) await reservarIntento(deps, ANA);
    reloj.fijar(hora('10:16'));

    await reservarIntento(deps, ANA);
    await reservarIntento(deps, ANA);

    expect(bitacora.registros.at(-1)).toEqual({
      evento: {
        usuarioId: null,
        accion: 'usuario.desbloquear',
        entidad: 'usuario',
        entidadId: 'ana',
        antes: { intentos_fallidos: 5, bloqueado_hasta: '2026-12-14T10:15:00.000Z' },
        despues: { intentos_fallidos: 1, bloqueado_hasta: null },
      },
      contexto: CONTEXTO,
    });
    expect(acciones()).toEqual(['usuario.bloquear', 'usuario.desbloquear']);
  });

  it('BR-63: con un máximo de 1, el intento tras vencer desbloquea y vuelve a bloquear', async () => {
    deps.parametros = new ParametrosEnMemoria({ loginMaxIntentos: 1, loginBloqueoMinutos: 15 });
    await reservarIntento(deps, ANA);
    reloj.fijar(hora('10:16'));

    await reservarIntento(deps, ANA);

    expect(acciones()).toEqual(['usuario.bloquear', 'usuario.desbloquear', 'usuario.bloquear']);
  });

  it('BR-63: si otro intento ganó la carrera y bloqueó, este no registra otro bloqueo', async () => {
    for (let i = 0; i < 4; i++) await reservarIntento(deps, ANA);
    usuarios.cambiosConcurrentes.push(() => ({
      intentosFallidos: 5,
      bloqueadoHasta: hora('10:15'),
    }));

    await expect(reservarIntento(deps, ANA)).resolves.toBe(false);

    expect(bitacora.registros).toEqual([]);
  });

  it('BR-70: si el evento no se puede registrar, el error sale y no se avisa del bloqueo', async () => {
    for (let i = 0; i < 4; i++) await reservarIntento(deps, ANA);
    bitacora.fallo = new Error('bitácora caída');
    const avisos: string[] = [];

    await expect(reservarIntento(deps, ANA, (id) => void avisos.push(id))).rejects.toThrow(
      'bitácora caída',
    );

    expect(avisos).toEqual([]);
  });

  it('BR-70: el estado se guarda dentro de la transacción del evento', async () => {
    const fuera: string[] = [];
    const guardar = usuarios.guardarEstado.bind(usuarios);
    usuarios.guardarEstado = (tx, ...resto) => {
      if (!bitacora.estaAbierta(tx)) fuera.push('guardarEstado');
      return guardar(tx, ...resto);
    };

    for (let i = 0; i < 5; i++) await reservarIntento(deps, ANA);
    await registrarInicioCorrecto(deps);

    expect(fuera).toEqual([]);
  });
});
