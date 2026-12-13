import { pedir } from './seguridad-api';

export type Area = {
  id: string;
  codigo: string;
  nombre: string;
  areaPadreId: string | null;
  jefeUsuarioId: string | null;
  activo: boolean;
};
export type Tercero = {
  id: string;
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
  correo: string | null;
  telefono: string | null;
  activo: boolean;
};
export type Usuario = {
  id: string;
  correo: string;
  nombreCompleto: string;
  cargo: string | null;
  areaId: string | null;
  activo: boolean;
  debeCambiarContrasena: boolean;
  intentosFallidos: number;
  bloqueadoHasta: string | null;
  rolIds: string[];
};
export type AltaDeUsuario = {
  correo: string;
  nombreCompleto: string;
  cargo?: string;
  areaId?: string;
  rolIds: string[];
};

export const listarAreas = () => pedir<Area[]>('GET', '/areas');
export const crearArea = (a: { codigo: string; nombre: string; jefeUsuarioId: string }) =>
  pedir<Area>('POST', '/areas', a);
export const editarArea = (
  id: string,
  cambios: { nombre?: string; jefeUsuarioId?: string | null; activo?: boolean },
) => pedir<Area>('PATCH', `/areas/${id}`, cambios);

export const listarTerceros = () => pedir<Tercero[]>('GET', '/terceros');
export const crearTercero = (t: {
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
  correo?: string;
  telefono?: string;
}) => pedir<Tercero>('POST', '/terceros', t);
export const editarTercero = (id: string, cambios: { activo?: boolean }) =>
  pedir<Tercero>('PATCH', `/terceros/${id}`, cambios);

export const listarUsuariosAdmin = () => pedir<Usuario[]>('GET', '/usuarios');
export const crearUsuario = (u: AltaDeUsuario) =>
  pedir<{ usuario: Usuario; contrasenaTemporal: string }>('POST', '/usuarios', u);
export const editarUsuario = (id: string, cambios: { activo?: boolean }) =>
  pedir<Usuario>('PATCH', `/usuarios/${id}`, cambios);
export const desbloquearUsuario = (id: string) =>
  pedir<void>('POST', `/usuarios/${id}/desbloquear`);
export const restablecerContrasena = (id: string) =>
  pedir<{ contrasenaTemporal: string }>('POST', `/usuarios/${id}/restablecer-contrasena`);
export const cambiarContrasena = (c: { actual: string; nueva: string }) =>
  pedir<void>('POST', '/sesion/contrasena', c);
