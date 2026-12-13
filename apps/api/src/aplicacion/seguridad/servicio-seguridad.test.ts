import type { PermisoEntrada } from '@sgd/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RepositorioSeguridadEnMemoria } from '../../../test/falsos/repositorio-seguridad-en-memoria.js';
import { ErrorDeRegla, ErrorDeValidacion, ErrorDuplicado, ErrorNoEncontrado } from '../errores.js';
import { crearServicioSeguridad, type Actor } from './servicio-seguridad.js';

const actor: Actor = {
  usuarioId: 'admin',
  contexto: { ip: '10.0.0.1', userAgent: 'prueba', requestId: 'r1' },
};
const CONFIGURAR: PermisoEntrada = {
  modulo: 'SEGURIDAD',
  accion: 'CONFIGURAR',
  alcanceOficina: 'TODAS',
};
const VER: PermisoEntrada = { modulo: 'REGISTRO', accion: 'VER', alcanceOficina: 'TODAS' };

let repo: RepositorioSeguridadEnMemoria;
let bitacora: BitacoraEnMemoria;
let servicio: ReturnType<typeof crearServicioSeguridad>;
let contador: number;

const acciones = () => bitacora.registros.map((r) => r.evento.accion);

beforeEach(() => {
  repo = new RepositorioSeguridadEnMemoria();
  bitacora = new BitacoraEnMemoria();
  contador = 0;
  servicio = crearServicioSeguridad({
    unidadDeTrabajo: bitacora,
    bitacora,
    repositorio: repo,
    nuevoId: () => `id-${++contador}`,
  });
  repo.usuarios = [
    { id: 'admin', nombreCompleto: 'Admin', activo: true },
    { id: 'ana', nombreCompleto: 'Ana', activo: true },
  ];
});

/** Un rol `ADMIN` con `SEGURIDAD · CONFIGURAR` asignado a `admin`. */
async function conAdministrador() {
  const rol = await servicio.crearRol({ codigo: 'ADMIN', nombre: 'Administrador' }, actor);
  await servicio.reemplazarPermisosDeRol(rol.id, [CONFIGURAR], actor);
  await servicio.reemplazarRolesDeUsuario('admin', [rol.id], actor);
  bitacora.registros.length = 0;
  return rol;
}

describe('roles (BR-50, BR-63, BR-70)', () => {
  it('BR-63: crear un rol lo guarda activo y registra rol.crear con el actor', async () => {
    const rol = await servicio.crearRol({ codigo: ' PASANTE ', nombre: ' Pasante ' }, actor);

    expect(rol).toEqual({ id: 'id-1', codigo: 'PASANTE', nombre: 'Pasante', activo: true });
    expect(bitacora.registros).toHaveLength(1);
    expect(bitacora.registros[0]).toMatchObject({
      evento: {
        usuarioId: 'admin',
        accion: 'rol.crear',
        entidad: 'rol',
        entidadId: 'id-1',
        antes: null,
      },
      contexto: actor.contexto,
    });
  });

  it('BR-60: el código debe tener formato válido, el nombre existir y el código no repetirse', async () => {
    await expect(servicio.crearRol({ codigo: 'mal', nombre: 'x' }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.crearRol({ codigo: 'BIEN', nombre: '  ' }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await servicio.crearRol({ codigo: 'BIEN', nombre: 'Bien' }, actor);
    await expect(
      servicio.crearRol({ codigo: 'BIEN', nombre: 'Otro' }, actor),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
  });

  it('BR-50: desactivar, activar y renombrar registran un evento cada uno; sin cambios no hay evento', async () => {
    const rol = await servicio.crearRol({ codigo: 'EXTRA', nombre: 'Extra' }, actor);
    bitacora.registros.length = 0;

    await servicio.editarRol(rol.id, { activo: false }, actor);
    await servicio.editarRol(rol.id, { activo: true, nombre: 'Extra 2' }, actor);
    await servicio.editarRol(rol.id, { nombre: 'Extra 2' }, actor);

    expect(acciones()).toEqual(['rol.desactivar', 'rol.activar', 'rol.editar']);
    expect(repo.roles[0]).toMatchObject({ activo: true, nombre: 'Extra 2' });
  });

  it('TEC: editar un rol inexistente o con nombre vacío falla', async () => {
    await expect(servicio.editarRol('no', { activo: false }, actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
    const rol = await servicio.crearRol({ codigo: 'EXTRA', nombre: 'Extra' }, actor);
    await expect(servicio.editarRol(rol.id, { nombre: '' }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
  });

  it('TEC: listar roles y permisos de un rol inexistente', async () => {
    await servicio.crearRol({ codigo: 'EXTRA', nombre: 'Extra' }, actor);
    expect(await servicio.listarRoles()).toHaveLength(1);
    expect(await servicio.listarUsuarios()).toHaveLength(2);
    await expect(servicio.permisosDeRol('no', false)).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });
});

describe('permisos de un rol (BR-60, BR-63)', () => {
  it('BR-63: otorgar, editar el alcance de oficina y revocar registran su evento', async () => {
    const rol = await servicio.crearRol({ codigo: 'EXTRA', nombre: 'Extra' }, actor);
    bitacora.registros.length = 0;

    await servicio.reemplazarPermisosDeRol(rol.id, [VER], actor);
    await servicio.reemplazarPermisosDeRol(rol.id, [{ ...VER, alcanceOficina: 'PROPIA' }], actor);
    await servicio.reemplazarPermisosDeRol(rol.id, [], actor);
    await servicio.reemplazarPermisosDeRol(rol.id, [VER], actor);

    expect(acciones()).toEqual([
      'permiso.otorgar',
      'permiso.editar',
      'permiso.revocar',
      'permiso.otorgar',
    ]);
    expect(repo.permisos).toHaveLength(1);
    expect(repo.permisos[0]).toMatchObject({ activo: true, alcanceOficina: 'TODAS' });
    expect(await servicio.permisosDeRol(rol.id, true)).toHaveLength(1);
  });

  it('BR-60: una combinación no válida, categoría y tipo a la vez o un tipo se rechazan sin cambios', async () => {
    const rol = await servicio.crearRol({ codigo: 'EXTRA', nombre: 'Extra' }, actor);
    for (const permiso of [
      { modulo: 'SEGURIDAD', accion: 'VER', alcanceOficina: 'PROPIA' },
      { ...VER, categoria: 'VALOR', tipoDocumentoId: 'a1b2c3d4-0000-4000-8000-000000000000' },
      { ...VER, tipoDocumentoId: 'a1b2c3d4-0000-4000-8000-000000000000' },
    ] as PermisoEntrada[]) {
      await expect(
        servicio.reemplazarPermisosDeRol(rol.id, [permiso], actor),
      ).rejects.toBeInstanceOf(ErrorDeRegla);
    }
    await expect(
      servicio.reemplazarPermisosDeRol(rol.id, [VER, VER], actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    expect(repo.permisos).toEqual([]);
  });

  it('CA-RBAC-03: un permiso por tipo se guarda con su tipo y no cubre a los demás', async () => {
    const memo = 'a1b2c3d4-0000-4000-8000-0000000000a1';
    repo.tiposExistentes.add(memo);
    const rol = await servicio.crearRol({ codigo: 'CONSULTOR', nombre: 'Consultor' }, actor);
    await servicio.reemplazarPermisosDeRol(rol.id, [{ ...VER, tipoDocumentoId: memo }], actor);
    expect(repo.permisos).toHaveLength(1);
    expect(repo.permisos[0]).toMatchObject({ tipoDocumentoId: memo, categoria: null });
  });

  it('TEC: un rol inexistente responde no encontrado', async () => {
    await expect(servicio.reemplazarPermisosDeRol('no', [], actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });

  // El repositorio en memoria no deshace nada: cada rechazo se prueba con su propio estado.
  it('BR-63: no se puede quitar el último permiso SEGURIDAD · CONFIGURAR', async () => {
    const rol = await conAdministrador();

    await expect(servicio.reemplazarPermisosDeRol(rol.id, [], actor)).rejects.toMatchObject({
      regla: 'BR-63',
    });
    expect(bitacora.registros).toEqual([]);
  });

  it('BR-63: no se puede desactivar el rol del último administrador', async () => {
    const rol = await conAdministrador();

    await expect(servicio.editarRol(rol.id, { activo: false }, actor)).rejects.toMatchObject({
      regla: 'BR-63',
    });
    expect(bitacora.registros).toEqual([]);
  });

  it('BR-63: si ya no había administrador, el cambio que lo arregla sí se permite', async () => {
    const rol = await servicio.crearRol({ codigo: 'ADMIN', nombre: 'Administrador' }, actor);
    await servicio.reemplazarRolesDeUsuario('admin', [rol.id], actor);

    await servicio.reemplazarPermisosDeRol(rol.id, [CONFIGURAR], actor);

    expect(await repo.contarAdministradores()).toBe(1);
  });
});

describe('roles de un usuario (BR-50, BR-63)', () => {
  it('BR-50: asignar, quitar y reasignar un rol conserva la fila y registra cada paso', async () => {
    const rol = await servicio.crearRol({ codigo: 'EXTRA', nombre: 'Extra' }, actor);
    bitacora.registros.length = 0;

    await servicio.reemplazarRolesDeUsuario('ana', [rol.id], actor);
    await servicio.reemplazarRolesDeUsuario('ana', [], actor);
    await servicio.reemplazarRolesDeUsuario('ana', [rol.id], actor);
    await servicio.reemplazarRolesDeUsuario('ana', [rol.id], actor);

    expect(acciones()).toEqual([
      'usuario_rol.asignar',
      'usuario_rol.quitar',
      'usuario_rol.asignar',
    ]);
    expect(repo.asignacionesGuardadas).toEqual([{ usuarioId: 'ana', rolId: rol.id, activo: true }]);
    expect(bitacora.registros[1]!.evento).toMatchObject({
      antes: { activo: true },
      despues: { activo: false },
    });
  });

  it('TEC: repetidos, roles inexistentes o inactivos y usuarios inexistentes se rechazan', async () => {
    const rol = await servicio.crearRol({ codigo: 'EXTRA', nombre: 'Extra' }, actor);
    await expect(
      servicio.reemplazarRolesDeUsuario('ana', [rol.id, rol.id], actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(servicio.reemplazarRolesDeUsuario('ana', ['no'], actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await servicio.editarRol(rol.id, { activo: false }, actor);
    await expect(servicio.reemplazarRolesDeUsuario('ana', [rol.id], actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.reemplazarRolesDeUsuario('nadie', [], actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });

  it('BR-63: el último administrador no puede quitarse el rol; con otro sí', async () => {
    const rol = await conAdministrador();
    await expect(servicio.reemplazarRolesDeUsuario('admin', [], actor)).rejects.toMatchObject({
      regla: 'BR-63',
    });

    await servicio.reemplazarRolesDeUsuario('ana', [rol.id], actor);
    await servicio.reemplazarRolesDeUsuario('admin', [], actor);

    expect(await repo.contarAdministradores()).toBe(1);
  });

  it('TEC: toda mutación toma el candado de seguridad', async () => {
    await servicio.crearRol({ codigo: 'EXTRA', nombre: 'Extra' }, actor);
    expect(repo.candados).toBe(1);
  });
});
