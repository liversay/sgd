import { isIPv4, isIPv6, SocketAddress } from 'node:net';

export type Json = string | number | boolean | null | Json[] | { [clave: string]: Json };

/**
 * Valor de `antes` o `despues`: un objeto o un arreglo. Un texto suelto no sirve: Drizzle vuelve a
 * interpretar un `jsonb` que es un texto (`"123"` se leería como `123`) y el hash no se recalcularía.
 */
export type JsonEstructurado = Json[] | { [clave: string]: Json };

/** Lo que cambió, tal como lo describe el caso de uso. */
export type EventoNuevo = {
  usuarioId: string | null;
  accion: string;
  entidad: string;
  entidadId: string;
  documentoId?: string | null;
  antes?: JsonEstructurado | null;
  despues?: JsonEstructurado | null;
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

/** Quita lo que PostgreSQL no guardaría igual en `varchar` ni en `jsonb`: NUL y sustitutos sueltos. */
export function limpiarTexto(texto: string): string {
  return texto.replaceAll('\u0000', '').replace(/\p{Surrogate}/gu, '\uFFFD');
}

/**
 * Recorta a lo que admite la columna, contando caracteres como PostgreSQL. Quita también lo que
 * la base no guardaría igual, o el hash no se podría recalcular.
 */
export function recortarUserAgent(ua: string | null): string | null {
  if (ua === null) return null;
  return Array.from(limpiarTexto(ua)).slice(0, MAXIMO_USER_AGENT).join('');
}

function limpiarValor(valor: Json): Json {
  if (typeof valor === 'string') return limpiarTexto(valor);
  if (valor === null || typeof valor !== 'object') return valor;
  if (Array.isArray(valor)) return valor.map(limpiarValor);
  return Object.fromEntries(
    Object.entries(valor).map(([clave, dato]) => [limpiarTexto(clave), limpiarValor(dato)]),
  );
}

/**
 * `antes` o `despues` tal como los guardará `jsonb`: lo que no es JSON se convierte como en
 * `JSON.stringify` y se quitan NUL y sustitutos sueltos de claves y valores, que `jsonb` rechaza.
 * Lo que entra en el hash es esto mismo, y es lo que se guarda (BR-72). Rechaza lo que no sea un
 * objeto o un arreglo (ver `JsonEstructurado`): es un error de programación, no un dato del cliente.
 */
export function limpiarJson(valor: JsonEstructurado | null | undefined): JsonEstructurado | null {
  if (valor === undefined || valor === null) return null;
  const comoJson = JSON.stringify(valor) as string | undefined;
  const leido = comoJson === undefined ? undefined : (JSON.parse(comoJson) as Json);
  if (leido === null || typeof leido !== 'object') {
    throw new TypeError('antes y despues deben ser un objeto o un arreglo');
  }
  return limpiarValor(leido) as JsonEstructurado;
}
