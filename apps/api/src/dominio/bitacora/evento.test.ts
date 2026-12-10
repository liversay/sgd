import { describe, expect, it } from 'vitest';
import { normalizarIp, recortarUserAgent } from './evento.js';

describe('normalización de los datos del cliente', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['2001:0DB8:0000:0000:0000:0000:0000:0001', '2001:db8::1'],
    ['2001:DB8::A', '2001:db8::a'],
    ['0:0:0:0:0:0:0:1', '::1'],
    ['::FFFF:1.2.3.4', '::ffff:1.2.3.4'],
    ['  10.0.0.1  ', '10.0.0.1'],
  ])('BR-72: la IP %j se escribe en su forma canónica %j', (entrada, esperada) => {
    expect(normalizarIp(entrada)).toBe(esperada);
  });

  it.each([
    ['1.2.3.4:80', '1.2.3.4'],
    ['[2001:DB8::1]:443', '2001:db8::1'],
    ['[::1]', '::1'],
    ['fe80::1%eth0', 'fe80::1'],
  ])('BR-72: de %j se guarda %j, sin puerto ni zona', (entrada, esperada) => {
    expect(normalizarIp(entrada)).toBe(esperada);
  });

  it.each([
    null,
    '',
    'abc',
    'unknown',
    '999.1.1.1',
    '001.2.3.4',
    '1.2.3.4/24',
    '1.2.3.4:abc',
    '1.2.3.4, 5.6.7.8',
    '[1.2.3.4]',
    '%eth0',
    'a'.repeat(10_000),
  ])('TEC: la IP no válida %j queda nula', (entrada) => {
    expect(normalizarIp(entrada)).toBeNull();
  });

  it('BR-72: un user_agent de 1000 caracteres se recorta a 255', () => {
    expect(recortarUserAgent('a'.repeat(1000))).toBe('a'.repeat(255));
  });

  it('BR-72: un user_agent corto o ausente no cambia', () => {
    expect(recortarUserAgent('Mozilla/5.0')).toBe('Mozilla/5.0');
    expect(recortarUserAgent(null)).toBeNull();
  });

  it('BR-72: el recorte cuenta caracteres, como varchar(255), sin partir ninguno', () => {
    expect(recortarUserAgent('😀'.repeat(300))).toBe('😀'.repeat(255));
  });

  it('TEC: quita lo que PostgreSQL no podría guardar tal cual (NUL y sustitutos sueltos)', () => {
    expect(recortarUserAgent('a\u0000b\uD800c')).toBe('ab�c');
  });
});
