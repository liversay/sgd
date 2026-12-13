import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import {
  RepositorioAdministracionUsuariosEnMemoria,
  credencialesFalsas,
} from '../../../test/falsos/repositorio-administracion-usuarios-en-memoria.js';
import { RepositorioSeguridadEnMemoria } from '../../../test/falsos/repositorio-seguridad-en-memoria.js';
import {
  ErrorDeRegla,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  ErrorSinPermiso,
} from '../errores.js';
import { RepositorioPermisosEnMemoria } from '../../../test/falsos/repositorio-permisos-en-memoria.js';
import { RepositorioUsuariosEnMemoria } from '../../../test/falsos/repositorio-usuarios-en-memoria.js';
import { ParametrosEnMemoria } from '../../../test/falsos/parametros-en-memoria.js';
import { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import { crearServicioUsuarios } from './servicio-usuarios.js';

const contexto = { ip: null, userAgent: null, requestId: null };
const permisosDe = (acciones: readonly ('VER' | 'CREAR' | 'EDITAR' | 'CONFIGURAR')[]) =>
  new PermisosEfectivos(
    acciones.map((accion) => ({
      modulo: 'SEGURIDAD' as const,
      accion,
      categoria: null,
      tipoDocumentoId: null,
      alcanceOficina: 'TODAS' as const,
    })),
  );
const actor: Actor = { usuarioId: 'admin', contexto };
const soloCrear: Actor = { usuarioId: 'rrhh', contexto };
const AHORA = new Date('2026-12-13T12:00:00Z');

let seg: RepositorioSeguridadEnMemoria;
let repo: RepositorioAdministracionUsuariosEnMemoria;
let bitacora: BitacoraEnMemoria;
let servicio: ReturnType<typeof crearServicioUsuarios>;
let acceso: RepositorioUsuariosEnMemoria;
let porUsuario: ConstructorParameters<typeof RepositorioPermisosEnMemoria>[0];
let reloj: RelojFalso;
let n: number;
const acciones = () => bitacora.registros.map((r) => r.evento.accion);

beforeEach(() => {
  seg = new RepositorioSeguridadEnMemoria();
  repo = new RepositorioAdministracionUsuariosEnMemoria(seg);
  bitacora = new BitacoraEnMemoria();
  n = 0;
  acceso = new RepositorioUsuariosEnMemoria();
  reloj = new RelojFalso(AHORA);
  seg.roles = [
    { id: 'rol-admin', codigo: 'ADMIN', nombre: 'Administrador', activo: true },
    { id: 'rol-reg', codigo: 'REGISTRADOR', nombre: 'Registrador', activo: true },
    { id: 'rol-off', codigo: 'VIEJO', nombre: 'Viejo', activo: false },
  ];
  seg.permisos = [
    {
      id: 'p1',
      rolId: 'rol-admin',
      modulo: 'SEGURIDAD',
      accion: 'CONFIGURAR',
      categoria: null,
      tipoDocumentoId: null,
      alcanceOficina: 'TODAS',
      activo: true,
    },
  ];
  repo.areasActivas.add('area-1');
  servicio = crearServicioUsuarios({
    unidadDeTrabajo: bitacora,
    bitacora,
    usuarios: repo,
    seguridad: seg,
    credenciales: credencialesFalsas,
    permisos: new RepositorioPermisosEnMemoria(
      (porUsuario = {
        admin: {
          roles: [],
          permisos: permisosDe(['VER', 'CREAR', 'EDITAR', 'CONFIGURAR']).todos(),
        },
        rrhh: { roles: [], permisos: permisosDe(['VER', 'CREAR', 'EDITAR']).todos() },
      }),
    ),
    acceso: { usuarios: acceso, parametros: new ParametrosEnMemoria() },
    reloj,
    nuevoId: () => `id-${++n}`,
  });
});

/** Registra el usuario en el contador de intentos del inicio de sesión, como hace la base. */
const conAcceso = (id: string, email: string) =>
  acceso.agregar({
    usuarioId: id,
    email,
    perfil: { activo: true, estado: { intentosFallidos: 0, bloqueadoHasta: null } },
  });

const nuevo = (extra = {}) => ({
  correo: ' Ana@SGD.test ',
  nombreCompleto: 'Ana Pérez',
  cargo: 'Analista',
  areaId: 'area-1',
  rolIds: ['rol-reg'],
  ...extra,
});

/** Un administrador activo ya existente, para que las desactivaciones no queden sin nadie. */
async function conAdministrador() {
  const { usuario } = await servicio.crear(
    nuevo({ correo: 'admin@sgd.test', nombreCompleto: 'Admin', rolIds: ['rol-admin'] }),
    actor,
  );
  bitacora.registros.length = 0;
  return usuario;
}

describe('alta de usuarios (BR-64, BR-70)', () => {
  it('BR-64: crea el usuario con contraseña temporal, que debe cambiar, y roles; registra los eventos', async () => {
    const r = await servicio.crear(nuevo(), actor);

    expect(r.contrasenaTemporal).toBe('Temporal-Aleatoria-1');
    expect(r.usuario).toMatchObject({
      correo: 'ana@sgd.test',
      nombreCompleto: 'Ana Pérez',
      activo: true,
      debeCambiarContrasena: true,
      rolIds: ['rol-reg'],
    });
    expect(acciones()).toEqual(['usuario.crear', 'usuario_rol.asignar']);
    // Ni la contraseña ni su hash llegan a la bitácora.
    expect(JSON.stringify(bitacora.registros)).not.toMatch(/Temporal|hash:/);
    expect(await servicio.listar({})).toHaveLength(1);
    expect((await servicio.detalle(r.usuario.id)).correo).toBe('ana@sgd.test');
  });

  it('TEC: valida correo, nombre, roles repetidos, oficina y roles inexistentes o inactivos', async () => {
    await expect(servicio.crear(nuevo({ correo: 'sin-arroba' }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.crear(nuevo({ nombreCompleto: ' ' }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(
      servicio.crear(nuevo({ rolIds: ['rol-reg', 'rol-reg'] }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(servicio.crear(nuevo({ areaId: 'no' }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.crear(nuevo({ rolIds: ['no'] }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.crear(nuevo({ rolIds: ['rol-off'] }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    expect(repo.filas).toEqual([]);
  });

  it('BR-64: el correo no puede repetirse', async () => {
    await servicio.crear(nuevo(), actor);
    await expect(servicio.crear(nuevo({ correo: 'ANA@sgd.test' }), actor)).rejects.toBeInstanceOf(
      ErrorDuplicado,
    );
  });

  it('TEC: sin oficina ni roles también es válido y un usuario inexistente da no encontrado', async () => {
    const r = await servicio.crear(nuevo({ areaId: null, cargo: ' ', rolIds: [] }), actor);
    expect(r.usuario).toMatchObject({ areaId: null, cargo: null, rolIds: [] });
    await expect(servicio.detalle('no')).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });
});

describe('edición y desactivación (BR-42, BR-61, BR-63)', () => {
  it('BR-70: editar el perfil registra usuario.editar; sin cambios no hay evento', async () => {
    const { usuario } = await servicio.crear(nuevo(), actor);
    bitacora.registros.length = 0;

    const editado = await servicio.editar(
      usuario.id,
      { nombreCompleto: 'Ana M. Pérez', cargo: null, areaId: null },
      actor,
    );
    await servicio.editar(usuario.id, { nombreCompleto: 'Ana M. Pérez' }, actor);

    expect(editado).toMatchObject({ nombreCompleto: 'Ana M. Pérez', cargo: null, areaId: null });
    expect(acciones()).toEqual(['usuario.editar']);
  });

  it('BR-61: desactivar revoca las sesiones abiertas y registra usuario.desactivar; activar lo revierte', async () => {
    await conAdministrador();
    const { usuario } = await servicio.crear(nuevo(), actor);
    repo.sesiones = [
      { usuarioId: usuario.id, sesionId: 's1' },
      { usuarioId: 'otro', sesionId: 's2' },
    ];
    bitacora.registros.length = 0;

    await servicio.editar(usuario.id, { activo: false }, actor);
    expect(repo.sesiones).toEqual([{ usuarioId: 'otro', sesionId: 's2' }]);
    await servicio.editar(usuario.id, { activo: true }, actor);

    expect(acciones()).toEqual(['usuario.desactivar', 'usuario.activar']);
  });

  it('BR-42: no se desactiva al jefe de una oficina activa', async () => {
    const { usuario } = await servicio.crear(nuevo(), actor);
    repo.jefes.add(usuario.id);
    await expect(servicio.editar(usuario.id, { activo: false }, actor)).rejects.toMatchObject({
      regla: 'BR-42',
    });
    expect((await servicio.detalle(usuario.id)).activo).toBe(true);
  });

  it('BR-63: no se desactiva al último administrador', async () => {
    const admin = await conAdministrador();
    await expect(servicio.editar(admin.id, { activo: false }, actor)).rejects.toBeInstanceOf(
      ErrorDeRegla,
    );
  });

  it('TEC: valida nombre y oficina; usuario inexistente', async () => {
    const { usuario } = await servicio.crear(nuevo(), actor);
    await expect(servicio.editar(usuario.id, { nombreCompleto: '' }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.editar(usuario.id, { areaId: 'no' }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.editar('no', { cargo: 'x' }, actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });
});

describe('desbloqueo, restablecimiento y cambio de contraseña (BR-64)', () => {
  it('BR-64: desbloquear limpia intentos y bloqueo, y deja el evento usuario.desbloquear', async () => {
    const { usuario } = await servicio.crear(nuevo(), actor);
    Object.assign(repo.filas[0]!, {
      intentosFallidos: 5,
      bloqueadoHasta: new Date(AHORA.getTime() + 60_000),
    });
    expect(await servicio.listar({ bloqueado: true })).toHaveLength(1);
    bitacora.registros.length = 0;

    await servicio.desbloquear(usuario.id, actor);

    expect(await servicio.listar({ bloqueado: true })).toEqual([]);
    expect(repo.filas[0]).toMatchObject({ intentosFallidos: 0, bloqueadoHasta: null });
    expect(acciones()).toEqual(['usuario.desbloquear']);
    await expect(servicio.desbloquear('no', actor)).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('BR-64: restablecer da una temporal nueva, revoca sesiones, obliga a cambiarla y no la registra', async () => {
    const { usuario } = await servicio.crear(nuevo(), actor);
    repo.filas[0]!.debeCambiarContrasena = false;
    repo.sesiones = [{ usuarioId: usuario.id, sesionId: 's1' }];
    bitacora.registros.length = 0;

    const r = await servicio.restablecerContrasena(usuario.id, actor);

    expect(r.contrasenaTemporal).toBe('Temporal-Aleatoria-1');
    expect(repo.filas[0]!.debeCambiarContrasena).toBe(true);
    expect(repo.sesiones).toEqual([]);
    expect(acciones()).toEqual(['usuario.restablecer_contrasena']);
    expect(JSON.stringify(bitacora.registros)).not.toMatch(/Temporal|hash:/);
    await expect(servicio.restablecerContrasena('no', actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });

  it('BR-64: cambiar la contraseña exige la actual, aplica la política y cierra las demás sesiones', async () => {
    const { usuario } = await servicio.crear(nuevo(), actor);
    const yo: Actor = { ...actor, usuarioId: usuario.id };
    conAcceso(usuario.id, usuario.correo);
    repo.sesiones = [
      { usuarioId: usuario.id, sesionId: 'esta' },
      { usuarioId: usuario.id, sesionId: 'otra' },
    ];
    bitacora.registros.length = 0;

    await expect(
      servicio.cambiarContrasena({ actual: 'incorrecta-123', nueva: 'caballo-grapa-nube-77' }, yo),
    ).rejects.toMatchObject({ detalles: [{ campo: 'actual' }] });
    await expect(
      servicio.cambiarContrasena({ actual: 'Temporal-Aleatoria-1', nueva: 'corta' }, yo),
    ).rejects.toMatchObject({ detalles: [{ campo: 'nueva', codigo: 'politica' }] });
    await expect(
      servicio.cambiarContrasena(
        { actual: 'Temporal-Aleatoria-1', nueva: 'Temporal-Aleatoria-1' },
        yo,
      ),
    ).rejects.toMatchObject({ detalles: [{ campo: 'nueva', codigo: 'igual' }] });
    expect(repo.filas[0]!.debeCambiarContrasena).toBe(true);

    await servicio.cambiarContrasena(
      { actual: 'Temporal-Aleatoria-1', nueva: 'caballo-grapa-nube-77', sesionId: 'esta' },
      yo,
    );

    expect(repo.filas[0]).toMatchObject({
      debeCambiarContrasena: false,
      hash: 'hash:caballo-grapa-nube-77',
    });
    expect(repo.sesiones).toEqual([{ usuarioId: usuario.id, sesionId: 'esta' }]);
    expect(acciones()).toEqual(['usuario.cambiar_contrasena']);
  });

  it('TEC: el contexto del usuario sale del repositorio', async () => {
    expect(await servicio.contexto('x')).toEqual({ area: null, esJefeDe: [] });
  });
});

/** El usuario que actúa tiene que existir en el repositorio, con su oficina. */
const existe = (id: string, areaId: string | null = null) => {
  repo.filas.push({
    id,
    correo: `${id}@sgd.test`,
    nombreCompleto: id,
    cargo: null,
    areaId,
    activo: true,
    debeCambiarContrasena: false,
    intentosFallidos: 0,
    bloqueadoHasta: null,
    hash: 'hash:x',
  });
  seg.usuarios.push({ id, nombreCompleto: id, activo: true });
};

describe('no dar ni tomar lo que no se tiene (BR-60, BR-61)', () => {
  it('BR-60: sin SEGURIDAD · CONFIGURAR no se crean usuarios con roles, pero sí sin roles', async () => {
    await expect(servicio.crear(nuevo(), soloCrear)).rejects.toBeInstanceOf(ErrorSinPermiso);
    expect(repo.filas).toEqual([]);
    const r = await servicio.crear(nuevo({ rolIds: [] }), soloCrear);
    expect(r.usuario.rolIds).toEqual([]);
  });

  it('BR-61: no se restablece la contraseña de quien tiene más permisos que quien actúa', async () => {
    const { usuario: admin } = await servicio.crear(nuevo({ rolIds: ['rol-admin'] }), actor);
    porUsuario![admin.id] = {
      roles: [],
      permisos: permisosDe(['VER', 'CREAR', 'EDITAR', 'CONFIGURAR']).todos(),
    };
    const { usuario: raso } = await servicio.crear(
      nuevo({ correo: 'b@sgd.test', rolIds: [] }),
      actor,
    );
    existe('rrhh');
    bitacora.registros.length = 0;
    const candados = seg.candados;

    await expect(servicio.restablecerContrasena(admin.id, soloCrear)).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
    expect(acciones()).toEqual([]);
    expect(repo.filas[0]!.hash).toBe('hash:Temporal-Aleatoria-1');
    // A un usuario sin permisos sí; y un administrador puede con cualquiera.
    await servicio.restablecerContrasena(raso.id, soloCrear);
    await servicio.restablecerContrasena(admin.id, actor);
    // Cada decisión se toma con el candado de seguridad: los cambios de permisos esperan.
    expect(seg.candados - candados).toBe(3);
    expect(acciones()).toEqual([
      'usuario.restablecer_contrasena',
      'usuario.restablecer_contrasena',
    ]);
  });
});

describe('editar a quien tiene más permisos (BR-61)', () => {
  it('BR-61: sin configurar la seguridad no se desactiva ni se mueve a un administrador; sí se edita su cargo', async () => {
    await conAdministrador();
    const { usuario: admin } = await servicio.crear(
      nuevo({ correo: 'otro@sgd.test', rolIds: ['rol-admin'] }),
      actor,
    );
    porUsuario![admin.id] = {
      roles: [],
      permisos: permisosDe(['VER', 'CREAR', 'EDITAR', 'CONFIGURAR']).todos(),
    };
    existe('rrhh');

    await expect(servicio.editar(admin.id, { activo: false }, soloCrear)).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
    await expect(servicio.editar(admin.id, { areaId: null }, soloCrear)).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
    await servicio.editar(admin.id, { cargo: 'Jefe de TI' }, soloCrear);
    await servicio.editar(admin.id, { activo: false }, actor);
    expect((await servicio.detalle(admin.id)).activo).toBe(false);
  });
});

describe('permisos de la oficina propia (BR-65)', () => {
  const propia = {
    modulo: 'REGISTRO' as const,
    accion: 'VER' as const,
    categoria: null,
    tipoDocumentoId: null,
    alcanceOficina: 'PROPIA' as const,
  };

  it('BR-65: un permiso PROPIA no cubre a otro PROPIA, ni siendo de la misma oficina', async () => {
    porUsuario!.rrhh = { roles: [], permisos: [propia] };
    const { usuario: mismo } = await servicio.crear(nuevo({ areaId: 'area-1', rolIds: [] }), actor);
    porUsuario![mismo.id] = { roles: [], permisos: [propia] };
    existe('rrhh', 'area-1');

    await expect(servicio.restablecerContrasena(mismo.id, soloCrear)).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
  });

  it('BR-65: quien no configura la seguridad no se cambia su propia oficina; el administrador sí', async () => {
    existe('rrhh', null);
    repo.areasActivas.add('area-2');

    await expect(servicio.editar('rrhh', { areaId: 'area-1' }, soloCrear)).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
    expect(repo.filas.find((f) => f.id === 'rrhh')!.areaId).toBeNull();
    // Cambiar la de otra persona es edición de datos; los administradores también la propia.
    await servicio.editar('rrhh', { areaId: 'area-2' }, actor);
    existe('admin', null);
    await servicio.editar('admin', { areaId: 'area-1' }, actor);
    expect(repo.filas.find((f) => f.id === 'admin')!.areaId).toBe('area-1');
  });
});

describe('intentos con la contraseña actual (BR-64)', () => {
  it('BR-64: errar la actual cuenta como un intento fallido y al llegar al máximo bloquea y cierra sesiones', async () => {
    const { usuario } = await servicio.crear(nuevo({ rolIds: [] }), actor);
    conAcceso(usuario.id, usuario.correo);
    repo.sesiones = [{ usuarioId: usuario.id, sesionId: 'esta' }];
    const yo: Actor = { ...actor, usuarioId: usuario.id };
    const intento = () =>
      servicio.cambiarContrasena({ actual: 'incorrecta-123', nueva: 'caballo-grapa-nube-77' }, yo);

    for (let i = 0; i < 5; i++) await expect(intento()).rejects.toBeInstanceOf(ErrorDeValidacion);

    expect(acceso.estado(usuario.id)?.bloqueadoHasta).not.toBeNull();
    expect(acciones()).toContain('usuario.bloquear');
    expect(repo.sesiones).toEqual([]);
    // Bloqueada: ni la contraseña correcta sirve.
    await expect(
      servicio.cambiarContrasena(
        { actual: 'Temporal-Aleatoria-1', nueva: 'caballo-grapa-nube-77' },
        yo,
      ),
    ).rejects.toMatchObject({ detalles: [{ campo: 'actual' }] });
    expect(repo.filas[0]!.hash).toBe('hash:Temporal-Aleatoria-1');
  });

  it('BR-64: acertar la actual reinicia el contador; una nueva rechazada por la política no gasta intentos', async () => {
    const { usuario } = await servicio.crear(nuevo({ rolIds: [] }), actor);
    conAcceso(usuario.id, usuario.correo);
    const yo: Actor = { ...actor, usuarioId: usuario.id };
    await expect(
      servicio.cambiarContrasena({ actual: 'incorrecta-123', nueva: 'caballo-grapa-nube-77' }, yo),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    expect(acceso.estado(usuario.id)?.intentosFallidos).toBe(1);
    await expect(
      servicio.cambiarContrasena({ actual: 'Temporal-Aleatoria-1', nueva: 'corta' }, yo),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    expect(acceso.estado(usuario.id)?.intentosFallidos).toBe(1);

    await servicio.cambiarContrasena(
      { actual: 'Temporal-Aleatoria-1', nueva: 'caballo-grapa-nube-77' },
      yo,
    );

    expect(acceso.estado(usuario.id)).toEqual({ intentosFallidos: 0, bloqueadoHasta: null });
  });
});
