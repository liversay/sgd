import { isIPv4, isIPv6, SocketAddress } from 'node:net';

export type Json = string | number | boolean | null | Json[] | { [clave: string]: Json };

/** Lo que cambió, tal como lo describe el caso de uso. */
export type EventoNuevo = {
  usuarioId: string | null;
  accion: string;
  entidad: string;
  entidadId: string;
  documentoId?: string | null;
  antes?: Json | null;
  despues?: Json | null;
};

/** Datos de la petición; `requestId` va al log, no a la tabla. */
export type ContextoAuditoria = {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
};

/** Evento completo y ya normalizado: lo que entra en el hash y se guarda tal cual (BR-72). */
export type EventoSellable = {
  ocurridoEn: Date;
  usuarioId: string | null;
  accion: string;
  entidad: string;
  entidadId: string;
  documentoId: string | null;
  antes: Json | null;
  despues: Json | null;
  ip: string | null;
  userAgent: string | null;
};

const MAXIMO_USER_AGENT = 255;

/**
 * Forma canónica de una IP, la misma que devuelve una columna `inet`: sin puerto ni zona.
 * Lo que no es una IP queda nulo: un dato raro del cliente no impide registrar.
 */
export function normalizarIp(ip: string | null): string | null {
  if (ip === null) return null;
  const texto = ip.trim();
  const entreCorchetes = /^\[([^\]]*)\](?::\d+)?$/.exec(texto)?.[1];
  const conPuerto = /^([\d.]+):\d+$/.exec(texto)?.[1];
  const [direccion = ''] = (entreCorchetes ?? conPuerto ?? texto).split('%');

  if (isIPv6(direccion)) return new SocketAddress({ address: direccion, family: 'ipv6' }).address;
  // Los corchetes solo encierran direcciones IPv6.
  return entreCorchetes === undefined && isIPv4(direccion) ? direccion : null;
}

/**
 * Recorta a lo que admite la columna, contando caracteres como PostgreSQL. Quita también lo que
 * la base no guardaría igual (NUL y sustitutos sueltos), o el hash no se podría recalcular.
 */
export function recortarUserAgent(ua: string | null): string | null {
  if (ua === null) return null;
  const limpio = ua.replaceAll('\u0000', '').replace(/\p{Surrogate}/gu, '�');
  return Array.from(limpio).slice(0, MAXIMO_USER_AGENT).join('');
}
