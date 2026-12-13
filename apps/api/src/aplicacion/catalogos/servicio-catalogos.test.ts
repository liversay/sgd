import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RepositorioCatalogosEnMemoria } from '../../../test/falsos/repositorio-catalogos-en-memoria.js';
import { ErrorDeRegla, ErrorDeValidacion, ErrorDuplicado, ErrorNoEncontrado } from '../errores.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import { crearServicioCatalogos } from './servicio-catalogos.js';

const actor: Actor = {
  usuarioId: 'admin',
  contexto: { ip: null, userAgent: null, requestId: null },
};
let repo: RepositorioCatalogosEnMemoria;
let bitacora: BitacoraEnMemoria;
let servicio: ReturnType<typeof crearServicioCatalogos>;
let n: number;
const acciones = () => bitacora.registros.map((r) => r.evento.accion);

beforeEach(() => {
  repo = new RepositorioCatalogosEnMemoria();
  repo.usuariosActivos = new Set(['jefe1', 'jefe2']);
  bitacora = new BitacoraEnMemoria();
  n = 0;
  servicio = crearServicioCatalogos({
    unidadDeTrabajo: bitacora,
    bitacora,
    repositorio: repo,
    nuevoId: () => `id-${++n}`,
  });
});

const nueva = (extra = {}) => ({
  codigo: 'leg',
  nombre: 'Legal',
  jefeUsuarioId: 'jefe1',
  ...extra,
});

describe('oficinas (BR-42, BR-70)', () => {
  it('BR-42: crea una oficina activa con jefe y registra area.crear', async () => {
    const area = await servicio.crearArea(nueva(), actor);

    expect(area).toMatchObject({ id: 'id-1', codigo: 'LEG', activo: true, jefeUsuarioId: 'jefe1' });
    expect(acciones()).toEqual(['area.crear']);
    expect(await servicio.listarAreas()).toHaveLength(1);
    expect((await servicio.detalleDeArea('id-1')).area.codigo).toBe('LEG');
  });

  it('BR-42: sin jefe o con un jefe inactivo responde regla BR-42', async () => {
    await expect(servicio.crearArea(nueva({ jefeUsuarioId: null }), actor)).rejects.toMatchObject({
      regla: 'BR-42',
    });
    await expect(
      servicio.crearArea(nueva({ jefeUsuarioId: 'nadie' }), actor),
    ).rejects.toBeInstanceOf(ErrorDeRegla);
    expect(repo.areas).toEqual([]);
  });

  it('TEC: valida código y nombre, rechaza duplicados y padres inexistentes', async () => {
    await expect(servicio.crearArea(nueva({ codigo: 'x' }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.crearArea(nueva({ nombre: ' ' }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.crearArea(nueva({ areaPadreId: 'no' }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await servicio.crearArea(nueva(), actor);
    await expect(servicio.crearArea(nueva(), actor)).rejects.toBeInstanceOf(ErrorDuplicado);
    await expect(servicio.detalleDeArea('no')).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('BR-42: no se puede quitar el jefe a una oficina activa ni activarla sin jefe', async () => {
    const a = await servicio.crearArea(nueva(), actor);
    await expect(servicio.editarArea(a.id, { jefeUsuarioId: null }, actor)).rejects.toMatchObject({
      regla: 'BR-42',
    });
    await expect(
      servicio.editarArea(a.id, { jefeUsuarioId: 'nadie' }, actor),
    ).rejects.toMatchObject({ regla: 'BR-42' });
    // Desactivada puede quedarse sin jefe, pero no volver a activarse así.
    await servicio.editarArea(a.id, { activo: false, jefeUsuarioId: null }, actor);
    await expect(servicio.editarArea(a.id, { activo: true }, actor)).rejects.toMatchObject({
      regla: 'BR-42',
    });
    await servicio.editarArea(a.id, { activo: true, jefeUsuarioId: 'jefe2' }, actor);
    expect(repo.areas[0]).toMatchObject({ activo: true, jefeUsuarioId: 'jefe2' });
  });

  it('BR-70: cambiar nombre, desactivar y activar registran un evento cada uno; sin cambios no hay evento', async () => {
    const a = await servicio.crearArea(nueva(), actor);
    bitacora.registros.length = 0;

    await servicio.editarArea(a.id, { nombre: 'Asesoría legal' }, actor);
    await servicio.editarArea(a.id, { activo: false }, actor);
    await servicio.editarArea(a.id, { activo: true }, actor);
    await servicio.editarArea(a.id, { nombre: 'Asesoría legal' }, actor);

    expect(acciones()).toEqual(['area.editar', 'area.desactivar', 'area.activar']);
  });

  it('TEC: el padre es solo organizativo, no admite ciclos y debe existir', async () => {
    const a = await servicio.crearArea(nueva(), actor);
    const b = await servicio.crearArea(nueva({ codigo: 'FIN', areaPadreId: a.id }), actor);
    await expect(servicio.editarArea(a.id, { areaPadreId: b.id }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.editarArea(a.id, { areaPadreId: a.id }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.editarArea(a.id, { areaPadreId: 'no' }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.editarArea(a.id, { nombre: '' }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.editarArea('no', {}, actor)).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await servicio.editarArea(b.id, { areaPadreId: null }, actor);
    expect(repo.areas[1]!.areaPadreId).toBeNull();
  });
});

const proveedor = (extra = {}) => ({
  tipoIdentificacion: 'ruc',
  identificacion: ' 8-123-45 ',
  razonSocial: ' Ferretería Central ',
  correo: 'ventas@central.test',
  ...extra,
});

describe('terceros (BR-17)', () => {
  it('BR-17: crea un tercero normalizado y registra tercero.crear', async () => {
    const t = await servicio.crearTercero(proveedor(), actor);

    expect(t).toMatchObject({
      tipoIdentificacion: 'RUC',
      identificacion: '8-123-45',
      razonSocial: 'Ferretería Central',
    });
    expect(acciones()).toEqual(['tercero.crear']);
    expect(await servicio.terceroPorId(t.id)).toEqual(t);
    expect(await servicio.listarTerceros({ q: 'ferre', activo: true })).toHaveLength(1);
    expect(await servicio.listarTerceros({ identificacion: '8-123-45' })).toHaveLength(1);
    expect(await servicio.listarTerceros({ q: 'otro' })).toEqual([]);
  });

  it('BR-17: la identificación es única, incluso al editar', async () => {
    await servicio.crearTercero(proveedor(), actor);
    const otro = await servicio.crearTercero(proveedor({ identificacion: '9-999' }), actor);
    await expect(
      servicio.crearTercero(proveedor({ identificacion: '8-123-45' }), actor),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
    await expect(
      servicio.editarTercero(otro.id, { identificacion: '8-123-45' }, actor),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
  });

  it('TEC: valida los datos y los terceros inexistentes', async () => {
    await expect(
      servicio.crearTercero(proveedor({ razonSocial: '' }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(servicio.crearTercero(proveedor({ correo: 'mal' }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(
      servicio.crearTercero(proveedor({ identificacion: '' }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.crearTercero(proveedor({ tipoIdentificacion: '' }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(servicio.terceroPorId('no')).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(servicio.editarTercero('no', {}, actor)).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('BR-50: editar y desactivar registran sus eventos; sin cambios no hay evento', async () => {
    const t = await servicio.crearTercero(proveedor(), actor);
    bitacora.registros.length = 0;

    await servicio.editarTercero(
      t.id,
      {
        razonSocial: 'Central S.A.',
        telefono: '555-0101',
        correo: null,
        tipoIdentificacion: 'cip',
      },
      actor,
    );
    await servicio.editarTercero(t.id, { activo: false }, actor);
    await servicio.editarTercero(t.id, { activo: false }, actor);

    expect(acciones()).toEqual(['tercero.editar', 'tercero.desactivar']);
    expect(repo.terceros[0]).toMatchObject({
      razonSocial: 'Central S.A.',
      correo: null,
      tipoIdentificacion: 'CIP',
      activo: false,
    });
  });
});
