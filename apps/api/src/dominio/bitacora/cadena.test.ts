import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { calcularHash, contenidoCanonico, HASH_INICIAL } from './cadena.js';
import type { EventoSellable } from './evento.js';

const evento: EventoSellable = {
  ocurridoEn: new Date('2026-12-10T14:05:09.007Z'),
  usuarioId: null,
  accion: 'usuario.bloquear',
  entidad: 'usuario',
  entidadId: '7b0c3c1e-0000-4000-8000-000000000001',
  documentoId: null,
  antes: { intentos_fallidos: 4, bloqueado_hasta: null },
  despues: { intentos_fallidos: 5, bloqueado_hasta: '2026-12-10T14:20:09.007Z' },
  ip: '2001:db8::1',
  userAgent: 'Mozilla/5.0 "prueba"',
};

const canonico =
  '{"accion":"usuario.bloquear",' +
  '"antes":{"bloqueado_hasta":null,"intentos_fallidos":4},' +
  '"despues":{"bloqueado_hasta":"2026-12-10T14:20:09.007Z","intentos_fallidos":5},' +
  '"documento_id":null,' +
  '"entidad":"usuario",' +
  '"entidad_id":"7b0c3c1e-0000-4000-8000-000000000001",' +
  '"ip":"2001:db8::1",' +
  '"ocurrido_en":"2026-12-10T14:05:09.007Z",' +
  '"user_agent":"Mozilla/5.0 \\"prueba\\"",' +
  '"usuario_id":null}';

describe('contenido canónico', () => {
  it('BR-72: es el JSON del evento con las claves ordenadas en todos los niveles', () => {
    expect(contenidoCanonico(evento)).toBe(canonico);
  });

  it('BR-72: no depende del orden de inserción de las claves', () => {
    const uno = { b: 1, a: { d: [{ f: 1, e: 2 }], c: true }, '10': 1, '2': 2 };
    const otro = { '2': 2, a: { c: true, d: [{ e: 2, f: 1 }] }, '10': 1, b: 1 };

    expect(contenidoCanonico({ ...evento, antes: uno })).toBe(
      contenidoCanonico({ ...evento, antes: otro }),
    );
    expect(contenidoCanonico({ ...evento, antes: uno })).toContain(
      '"antes":{"10":1,"2":2,"a":{"c":true,"d":[{"e":2,"f":1}]},"b":1}',
    );
  });

  it('BR-72: ordena las claves por unidades de código, no según el idioma', () => {
    expect(contenidoCanonico({ ...evento, antes: { é: 3, a: 2, Z: 1 } })).toContain(
      '"antes":{"Z":1,"a":2,"é":3}',
    );
  });

  it('BR-72: la fecha lleva milisegundos aunque sean cero', () => {
    const ocurridoEn = new Date('2026-12-10T14:05:09Z');

    expect(contenidoCanonico({ ...evento, ocurridoEn })).toContain(
      '"ocurrido_en":"2026-12-10T14:05:09.000Z"',
    );
  });

  it('BR-72: no incluye propiedades ajenas al evento, como el id de la fila', () => {
    const fila = { ...evento, id: 7, hash: 'x' };

    expect(contenidoCanonico(fila)).toBe(canonico);
  });

  it('BR-72: serializa antes y despues como los guardaría jsonb', () => {
    const antes = { a: undefined, b: Number.NaN, c: new Date('2026-12-10T00:00:00Z') };

    expect(contenidoCanonico({ ...evento, antes: antes as never })).toContain(
      '"antes":{"b":null,"c":"2026-12-10T00:00:00.000Z"}',
    );
  });
});

describe('cadena de hash', () => {
  const sha256 = (texto: string) => createHash('sha256').update(texto, 'utf8').digest('hex');

  it('BR-72: el primer hash_anterior son 64 ceros', () => {
    expect(HASH_INICIAL).toBe('0'.repeat(64));
  });

  it('BR-72: el hash es SHA-256 de hash_anterior seguido del contenido canónico', () => {
    expect(calcularHash(HASH_INICIAL, evento)).toBe(sha256('0'.repeat(64) + canonico));
  });

  it('BR-72: cambiar el hash anterior cambia el hash', () => {
    expect(calcularHash('1'.repeat(64), evento)).not.toBe(calcularHash(HASH_INICIAL, evento));
  });

  it.each<Partial<EventoSellable>>([
    { ocurridoEn: new Date('2026-12-10T14:05:09.008Z') },
    { usuarioId: '7b0c3c1e-0000-4000-8000-000000000002' },
    { accion: 'usuario.desbloquear' },
    { entidad: 'session' },
    { entidadId: 'otro' },
    { documentoId: '7b0c3c1e-0000-4000-8000-000000000003' },
    { antes: null },
    { despues: { intentos_fallidos: 6, bloqueado_hasta: null } },
    { ip: '2001:db8::2' },
    { userAgent: null },
  ])('BR-72: cambiar %o cambia el hash', (cambio) => {
    expect(calcularHash(HASH_INICIAL, { ...evento, ...cambio })).not.toBe(
      calcularHash(HASH_INICIAL, evento),
    );
  });
});
