import { createHash } from 'node:crypto';
import type { EventoSellable, Json } from './evento.js';

/** `hash_anterior` del primer evento de la cadena. */
export const HASH_INICIAL = '0'.repeat(64);

/** JSON sin espacios y con las claves ordenadas en todos los niveles. */
function serializar(valor: Json): string {
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor);
  if (Array.isArray(valor)) return `[${valor.map(serializar).join(',')}]`;
  const pares = Object.keys(valor)
    .sort()
    .map((clave) => `${JSON.stringify(clave)}:${serializar(valor[clave] as Json)}`);
  return `{${pares.join(',')}}`;
}

/** Texto que se sella. Se puede reconstruir leyendo la fila de la base (BR-72). */
export function contenidoCanonico(e: EventoSellable): string {
  const contenido = {
    ocurrido_en: e.ocurridoEn.toISOString(),
    usuario_id: e.usuarioId,
    accion: e.accion,
    entidad: e.entidad,
    entidad_id: e.entidadId,
    documento_id: e.documentoId,
    antes: e.antes,
    despues: e.despues,
    ip: e.ip,
    user_agent: e.userAgent,
  };
  // La ida y vuelta por JSON deja `antes` y `despues` como los guardará `jsonb`.
  return serializar(JSON.parse(JSON.stringify(contenido)) as Json);
}

export function calcularHash(hashAnterior: string, e: EventoSellable): string {
  return createHash('sha256')
    .update(hashAnterior + contenidoCanonico(e), 'utf8')
    .digest('hex');
}
