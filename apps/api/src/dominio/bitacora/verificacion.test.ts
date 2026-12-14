import { describe, expect, it } from 'vitest';
import { calcularHash, HASH_INICIAL } from './cadena.js';
import { VerificadorDeCadena, type EventoGuardado } from './verificacion.js';

function cadena(n: number): EventoGuardado[] {
  const eventos: EventoGuardado[] = [];
  let anterior = HASH_INICIAL;
  for (let i = 1; i <= n; i++) {
    const base = {
      ocurridoEn: new Date(2026, 11, 1, 0, i),
      usuarioId: null,
      accion: 'x.y',
      entidad: 'x',
      entidadId: String(i),
      documentoId: null,
      antes: null,
      despues: { estado: 'A' },
      ip: null,
      userAgent: null,
    };
    const hash = calcularHash(anterior, base);
    eventos.push({ ...base, id: i, hashAnterior: anterior, hash });
    anterior = hash;
  }
  return eventos;
}
const recorrer = (eventos: EventoGuardado[]) => {
  const v = new VerificadorDeCadena();
  for (const e of eventos) if (!v.agregar(e)) break;
  return v;
};

describe('TEC: verificación de la cadena de la bitácora (BR-72, BR-73)', () => {
  it('una cadena íntegra se verifica completa', () => {
    const v = recorrer(cadena(20));
    expect(v).toMatchObject({ verificados: 20, ultimoId: 20, primerInvalido: null });
  });

  it('reporta el primer evento modificado', () => {
    const c = cadena(10);
    c[4] = { ...c[4]!, despues: { estado: 'B' } };
    const v = recorrer(c);
    expect(v.primerInvalido).toMatchObject({ id: 5, hashAlmacenado: c[4]!.hash });
    expect(v.primerInvalido!.hashCalculado).not.toBe(c[4]!.hash);
    expect(v.verificados).toBe(4);
  });

  it('un evento eliminado se reporta en el siguiente', () => {
    const c = cadena(10);
    c.splice(5, 1);
    expect(recorrer(c).primerInvalido?.id).toBe(7);
  });

  it('un primer evento que no parte del hash inicial es inválido y se deja de recorrer', () => {
    const c = cadena(3).slice(1);
    const v = new VerificadorDeCadena();
    expect(v.agregar(c[0]!)).toBe(false);
    expect(v.agregar(c[1]!)).toBe(false);
    expect(v.primerInvalido?.id).toBe(2);
  });
});
