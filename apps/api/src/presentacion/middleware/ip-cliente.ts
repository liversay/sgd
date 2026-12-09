import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context, MiddlewareHandler } from 'hono';
import { CABECERA_IP_CLIENTE } from '../../infraestructura/auth/crear-auth.js';

/**
 * Better Auth solo conoce la IP del cliente por cabeceras (límite por IP, `session.ip_address`).
 * Este middleware reemplaza la cabecera interna por la IP del socket, así el cliente no puede
 * elegir su IP. Con un proxy de confianza delante (TRUST_PROXY=true), la IP es la última de
 * X-Forwarded-For: la que agregó el proxy; las anteriores las pudo escribir el cliente.
 */
export function ipCliente({ confiarEnProxy }: { confiarEnProxy: boolean }): MiddlewareHandler {
  return async (c, next) => {
    const headers = new Headers(c.req.raw.headers);
    headers.delete(CABECERA_IP_CLIENTE);
    const ip = (confiarEnProxy && ultimaReenviada(c)) || ipDelSocket(c);
    if (ip) headers.set(CABECERA_IP_CLIENTE, ip);
    c.req.raw = new Request(c.req.raw, { headers });
    await next();
  };
}

function ultimaReenviada(c: Context): string | undefined {
  return c.req
    .header('X-Forwarded-For')
    ?.split(',')
    .map((ip) => ip.trim())
    .filter(Boolean)
    .at(-1);
}

function ipDelSocket(c: Context): string | undefined {
  try {
    return getConnInfo(c).remote.address;
  } catch {
    // Sin servidor de Node (p. ej. `app.request` en pruebas) no hay socket.
    return undefined;
  }
}
