import { pedir } from './seguridad-api';

export type Area = {
  id: string;
  codigo: string;
  nombre: string;
  areaPadreId: string | null;
  jefeUsuarioId: string | null;
  activo: boolean;
  actualizadoEn: string;
};
export type Tercero = {
  id: string;
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
  correo: string | null;
  telefono: string | null;
  activo: boolean;
  actualizadoEn: string;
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
  actualizadoEn: string;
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
export const editarArea = (id: string, cambios: Record<string, unknown>, version: string) =>
  pedir<Area>('PATCH', `/areas/${id}`, cambios, version);

export const listarTerceros = () => pedir<Tercero[]>('GET', '/terceros');
export const crearTercero = (t: {
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
  correo?: string;
  telefono?: string;
}) => pedir<Tercero>('POST', '/terceros', t);
export const editarTercero = (id: string, cambios: Record<string, unknown>, version: string) =>
  pedir<Tercero>('PATCH', `/terceros/${id}`, cambios, version);

export const listarUsuariosAdmin = () => pedir<Usuario[]>('GET', '/usuarios');
export const crearUsuario = (u: AltaDeUsuario) =>
  pedir<{ usuario: Usuario; contrasenaTemporal: string }>('POST', '/usuarios', u);
export const editarUsuario = (id: string, cambios: Record<string, unknown>, version: string) =>
  pedir<Usuario>('PATCH', `/usuarios/${id}`, cambios, version);
export const desbloquearUsuario = (id: string) =>
  pedir<void>('POST', `/usuarios/${id}/desbloquear`);
export const restablecerContrasena = (id: string) =>
  pedir<{ contrasenaTemporal: string }>('POST', `/usuarios/${id}/restablecer-contrasena`);
export const cambiarContrasena = (c: { actual: string; nueva: string }) =>
  pedir<void>('POST', '/sesion/contrasena', c);

export type Feriado = {
  id: string;
  fecha: string;
  descripcion: string;
  activo: boolean;
  actualizadoEn: string;
};
export type Motivo = {
  id: string;
  tipo: 'RECHAZO' | 'DEVOLUCION' | 'ANULACION';
  codigo: string;
  descripcion: string;
  activo: boolean;
  actualizadoEn: string;
};
export type Parametro = {
  clave: string;
  valor: string | number;
  descripcion: string;
  actualizadoEn: string;
  actualizadoPor: string | null;
};

export const listarFeriados = () => pedir<Feriado[]>('GET', '/feriados');
export const crearFeriado = (f: { fecha: string; descripcion: string }) =>
  pedir<Feriado>('POST', '/feriados', f);
export const editarFeriado = (
  id: string,
  cambios: { activo?: boolean; descripcion?: string },
  version: string,
) => pedir<Feriado>('PATCH', `/feriados/${id}`, cambios, version);

export const listarMotivos = () => pedir<Motivo[]>('GET', '/motivos?activo=todos');
export const crearMotivo = (m: { tipo: Motivo['tipo']; codigo: string; descripcion: string }) =>
  pedir<Motivo>('POST', '/motivos', m);
export const editarMotivo = (
  id: string,
  cambios: { activo?: boolean; descripcion?: string },
  version: string,
) => pedir<Motivo>('PATCH', `/motivos/${id}`, cambios, version);

export const listarParametros = () => pedir<Parametro[]>('GET', '/parametros');
export const editarParametro = (clave: string, valor: string | number, version: string) =>
  pedir<Parametro>('PATCH', `/parametros/${clave}`, { valor }, version);
