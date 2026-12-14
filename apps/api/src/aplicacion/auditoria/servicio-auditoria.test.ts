import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { calcularHash, HASH_INICIAL } from '../../dominio/bitacora/cadena.js';
import type { EventoGuardado } from '../../dominio/bitacora/verificacion.js';
import { ErrorDeValidacion, ErrorNoEncontrado } from '../errores.js';
import type { EventoConsultado, RepositorioAuditoria, SelloFila } from './puertos.js';
import { crearServicioAuditoria } from './servicio-auditoria.js';

const pa = (f: string) => new Date(`${f.replace(' ', 'T')}:00-05:00`);
const actor = { usuarioId: 'aud', contexto: { ip: null, userAgent: null, requestId: null } };

let eventos: EventoGuardado[];
let lote: EventoConsultado[];
const consultas: { limite: number; despuesDeId?: number }[] = [];
let sellos: SelloFila[];
let verifican: string[];
let avisos: unknown[];
let bitacora: BitacoraEnMemoria;
let reloj: RelojFalso;

function cadena(n: number): EventoGuardado[] {
  const salida: EventoGuardado[] = [];
  let anterior = HASH_INICIAL;
  for (let i = 1; i <= n; i++) {
    const base = {
      ocurridoEn: new Date(2026, 11, 1, 0, i),
      usuarioId: null,
      accion: 'a.b',
      entidad: 'x',
      entidadId: String(i),
      documentoId: null,
      antes: null,
      despues: null,
      ip: null,
      userAgent: null,
    };
    const hash = calcularHash(anterior, base);
    salida.push({ ...base, id: i, hashAnterior: anterior, hash });
    anterior = hash;
  }
  return salida;
}

const repo: RepositorioAuditoria = {
  leerLote: async (despues, limite) => eventos.filter((e) => e.id > despues).slice(0, limite),
  eventoPorId: async (id) => eventos.find((e) => e.id === id) ?? null,
  bloquearBitacoraTx: async () => {},
  ultimoEventoTx: async () => eventos.at(-1) ?? null,
  selloEntreTx: async (_tx, desde, hasta) =>
    sellos.find((s) => s.generadoEn >= desde && s.generadoEn <= hasta) ?? null,
  insertarSelloTx: async (_tx, s) => {
    sellos.push({ id: sellos.length + 1, ...s });
    return sellos.length;
  },
  usuariosQueVerificanTx: async () => verifican,
  avisarSelloTx: async (_tx, a) => {
    avisos.push(...a);
  },
  consultarBitacora: async (_f, o) => {
    consultas.push(o);
    return lote.slice(0, o.limite);
  },
  eventoConsultado: async (id) => lote.find((e) => e.id === id) ?? null,
  ultimoEventoId: async () => eventos.length,
  listarSellos: async () => sellos,
  selloPorId: async (id) => sellos.find((s) => s.id === id) ?? null,
};
const servicio = () =>
  crearServicioAuditoria({
    unidadDeTrabajo: bitacora,
    bitacora,
    repositorio: repo,
    reloj,
    nuevoId: () => 'n',
  });

beforeEach(() => {
  eventos = cadena(2500);
  lote = Array.from({ length: 5 }, (_, i) => ({
    id: i + 1,
    ocurridoEn: new Date('2026-12-01T00:00:00Z'),
    usuario: null,
    accion: i === 0 ? '=cmd' : 'a.b',
    entidad: 'x',
    entidadId: 'e',
    documentoId: null,
    documentoNumero: null,
    antes: null,
    despues: { k: 'v, "q"' },
    ip: null,
    userAgent: null,
    hashAnterior: 'a',
    hash: 'b',
  }));
  consultas.length = 0;
  sellos = [];
  verifican = ['aud', 'adm'];
  avisos = [];
  bitacora = new BitacoraEnMemoria();
  reloj = new RelojFalso(pa('2026-12-14 23:59'));
});

describe('TEC: verificación y sello de la bitácora (BR-72, BR-73, BR-75)', () => {
  it('verifica la cadena en varios lotes y deja el evento con el resultado', async () => {
    const r = await servicio().verificar({}, actor);
    expect(r).toMatchObject({ integra: true, eventosVerificados: 2500, ultimoEventoId: 2500 });
    expect(bitacora.registros[0]!.evento).toMatchObject({
      accion: 'bitacora.verificar',
      despues: { resultado: 'ÍNTEGRA' },
    });
  });

  it('se detiene en el primer evento alterado, incluso en otro lote', async () => {
    eventos[1500] = { ...eventos[1500]!, accion: 'otra' };
    const r = await servicio().verificar({}, actor);
    expect(r.integra).toBe(false);
    expect(r.primerEventoInvalido?.id).toBe(1501);
    expect(r.eventosVerificados).toBe(1500);
  });

  it('con sello: coincide, no coincide o su evento ya no existe', async () => {
    const ultimo = eventos.at(-1)!;
    const s = servicio();
    expect(
      (await s.verificar({ sello: { ultimoBitacoraId: 2500, ultimoHash: ultimo.hash } }, actor))
        .sello,
    ).toEqual({ ultimoBitacoraId: 2500, coincide: true });
    const otro = await s.verificar(
      { sello: { ultimoBitacoraId: 2500, ultimoHash: 'a'.repeat(64) } },
      actor,
    );
    expect(otro.integra).toBe(false);
    eventos.length = 2000;
    const truncado = await s.verificar(
      { sello: { ultimoBitacoraId: 2500, ultimoHash: ultimo.hash } },
      actor,
    );
    expect(truncado).toMatchObject({ integra: false, primerEventoInvalido: null });
  });

  it('rechaza un sello mal formado', async () => {
    for (const sello of [
      { ultimoBitacoraId: 0, ultimoHash: 'a'.repeat(64) },
      { ultimoBitacoraId: 5, ultimoHash: 'XYZ' },
    ])
      await expect(servicio().verificar({ sello }, actor)).rejects.toBeInstanceOf(
        ErrorDeValidacion,
      );
  });

  it('el sello se genera a las 23:59 de Panamá, una vez al día, y avisa a quienes verifican', async () => {
    reloj.fijar(pa('2026-12-14 23:58'));
    expect(await servicio().sellarSiCorresponde()).toBeNull();
    reloj.fijar(pa('2026-12-14 23:59'));
    const s = await servicio().sellarSiCorresponde();
    expect(s).toMatchObject({ ultimoBitacoraId: 2500, notificados: ['aud', 'adm'] });
    expect(avisos).toHaveLength(2);
    expect(await servicio().sellarSiCorresponde()).toBeNull();
    reloj.fijar(pa('2026-12-15 23:59'));
    expect(await servicio().sellarSiCorresponde()).not.toBeNull();
  });

  it('sin eventos no hay nada que sellar; un sello inexistente es 404', async () => {
    eventos = [];
    expect(await servicio().sellarSiCorresponde()).toBeNull();
    await expect(servicio().sello(9)).rejects.toBeInstanceOf(ErrorNoEncontrado);
    expect(await servicio().listarSellos({})).toEqual([]);
  });

  it('la consulta pide uno más para saber si hay otra página y el detalle exige que exista', async () => {
    const s = servicio();
    const pagina = await s.consultar({}, { orden: 'desc', limite: 3 });
    expect(pagina.eventos.map((e) => e.id)).toEqual([1, 2, 3]);
    expect(pagina.siguiente).toBe(3);
    expect((await s.consultar({}, { orden: 'desc', limite: 10 })).siguiente).toBeNull();
    expect((await s.evento(2)).id).toBe(2);
    await expect(s.evento(99)).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('exportar deja el evento con los filtros y entrega el CSV sin fórmulas ejecutables', async () => {
    const flujo = await servicio().exportar({ accion: 'a.b' }, actor);
    expect(bitacora.registros[0]!.evento).toMatchObject({
      accion: 'bitacora.exportar',
      despues: { filtros: { accion: 'a.b' } },
    });
    const csv = await new Response(flujo).text();
    expect(csv.split('\r\n')).toHaveLength(7);
    expect(csv).toContain("'=cmd");
    expect(csv).toContain('"{""k"":""v, \\""q\\""""}"');
  });
});
