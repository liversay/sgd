import { describe, expect, it } from 'vitest';
import { RepositorioPerfilesEnMemoria } from '../../../test/falsos/repositorio-perfiles-en-memoria.js';
import { obtenerPerfilActivo } from './perfil.js';

const ana = {
  id: 'u1',
  nombreCompleto: 'Ana Pérez',
  cargo: 'Analista',
  activo: true,
  areaId: null,
  debeCambiarContrasena: false,
};

describe('obtenerPerfilActivo', () => {
  it('BR-61: entrega el perfil de un usuario activo', async () => {
    expect(await obtenerPerfilActivo(new RepositorioPerfilesEnMemoria(ana), 'u1')).toEqual(ana);
  });

  it('BR-61: no entrega nada si el usuario está inactivo', async () => {
    const perfiles = new RepositorioPerfilesEnMemoria({ ...ana, activo: false });

    expect(await obtenerPerfilActivo(perfiles, 'u1')).toBeNull();
  });

  it('BR-61: no entrega nada si el `user` no tiene perfil', async () => {
    expect(await obtenerPerfilActivo(new RepositorioPerfilesEnMemoria(), 'u1')).toBeNull();
  });
});
