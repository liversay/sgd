import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { RepositorioCatalogosEnMemoria } from '../../../test/falsos/repositorio-catalogos-en-memoria.js';
import { RepositorioReglasEnMemoria } from '../../../test/falsos/repositorio-reglas-en-memoria.js';
import { RepositorioTiposEnMemoria } from '../../../test/falsos/repositorio-tipos-en-memoria.js';
import {
  ErrorDeArchivo,
  ErrorDeRegla,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
} from '../errores.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import type { ExtractorPdf, FirmadorPdfOrigen } from './puertos.js';
import { crearServicioExtraccion } from './servicio-extraccion.js';

const actor: Actor = { usuarioId: 'ana', contexto: { ip: null, userAgent: null, requestId: null } };
const PDF = new TextEncoder().encode('%PDF-1.4 contenido');

let texto = '';
const extractor: ExtractorPdf = {
  leerTexto: async () => {
    if (texto === 'ROTO') throw new Error('PDF dañado');
    return texto;
  },
  sha256: () => 'a'.repeat(64),
};
const firmador: FirmadorPdfOrigen = {
  firmar: (d, t) => `firma:${d.nombre}:${d.usuarioId}:${t.toISOString()}`,
  verificar: () => true,
};

let reglas: RepositorioReglasEnMemoria;
let tipos: RepositorioTiposEnMemoria;
let catalogos: RepositorioCatalogosEnMemoria;
let bitacora: BitacoraEnMemoria;
let servicio: ReturnType<typeof crearServicioExtraccion>;
let n: number;
let maxMb: number;

beforeEach(() => {
  reglas = new RepositorioReglasEnMemoria();
  tipos = new RepositorioTiposEnMemoria();
  catalogos = new RepositorioCatalogosEnMemoria();
  bitacora = new BitacoraEnMemoria();
  n = 0;
  maxMb = 20;
  texto = '';
  tipos.tipos.push(
    {
      id: 'memo',
      categoria: 'ADMINISTRATIVO',
      codigo: 'MEMO',
      claseValor: null,
      nombre: 'Memo',
      descripcion: null,
      confidencialPorDefecto: false,
      activo: true,
    },
    {
      id: 'oc',
      categoria: 'VALOR',
      codigo: 'OC',
      claseValor: 'ORDEN_COMPRA',
      nombre: 'Orden de compra',
      descripcion: null,
      confidencialPorDefecto: false,
      activo: true,
    },
  );
  tipos.campos.push({
    id: 'c1',
    tipoDocumentoId: 'oc',
    clave: 'centro_costo',
    etiqueta: 'Centro de costo',
    tipoDato: 'texto',
    obligatorio: false,
    orden: 1,
    opciones: null,
    validacion: null,
    ayuda: null,
    activo: true,
  });
  servicio = crearServicioExtraccion({
    unidadDeTrabajo: bitacora,
    bitacora,
    reglas,
    tipos,
    terceros: catalogos,
    extractor,
    firmador,
    reloj: new RelojFalso(new Date('2026-12-13T10:00:00Z')),
    pdfMaxMb: async () => maxMb,
    nuevoId: () => `r-${++n}`,
  });
});

const etiqueta = (campo: string, e: string) => ({
  campo,
  metodo: 'ETIQUETA' as const,
  etiqueta: e,
});

describe('reglas de extracción (BR-18, BR-25, BR-50, BR-63)', () => {
  it('CA-EXT-01: define reglas por etiqueta y por patrón y deja un evento por cada una', async () => {
    const a = await servicio.crearRegla('memo', etiqueta('asunto', 'Asunto:'), actor);
    await servicio.crearRegla(
      'memo',
      { campo: 'descripcion', metodo: 'PATRON', patron: 'Descripción:\\s*(.+)' },
      actor,
    );
    expect(a).toMatchObject({ id: 'r-1', tipoDocumentoId: 'memo', activo: true, patron: null });
    expect(reglas.reglas).toHaveLength(2);
    expect(bitacora.registros.map((r) => r.evento.accion)).toEqual([
      'regla_extraccion.crear',
      'regla_extraccion.crear',
    ]);
    expect(bitacora.registros[0]!.evento.despues).toMatchObject({ campo: 'asunto' });
  });

  it('CA-EXT-01: acepta la clave de un campo adicional del tipo', async () => {
    await servicio.crearRegla('oc', etiqueta('centro_costo', 'Centro de costo:'), actor);
    expect(reglas.reglas[0]!.campo).toBe('centro_costo');
  });

  it.each([
    ['monto en un tipo administrativo', 'memo', etiqueta('monto', 'Monto:'), 'campo'],
    ['campo que no es base ni adicional', 'memo', etiqueta('color', 'Color:'), 'campo'],
    [
      'patrón sin grupo',
      'memo',
      { campo: 'asunto', metodo: 'PATRON' as const, patron: 'Asunto:.+' },
      'patron',
    ],
    [
      'patrón inválido',
      'memo',
      { campo: 'asunto', metodo: 'PATRON' as const, patron: 'Asunto:(' },
      'patron',
    ],
    ['etiqueta sin etiqueta', 'memo', { campo: 'asunto', metodo: 'ETIQUETA' as const }, 'etiqueta'],
    ['etiqueta con patrón', 'memo', { ...etiqueta('asunto', 'A:'), patron: '(x)' }, 'patron'],
    [
      'patrón con etiqueta',
      'memo',
      { campo: 'asunto', metodo: 'PATRON' as const, patron: '(x)', etiqueta: 'A:' },
      'etiqueta',
    ],
    ['método desconocido', 'memo', { campo: 'asunto', metodo: 'OTRO' as never }, 'metodo'],
  ])('CA-EXT-01: rechaza %s con 422 y no crea nada', async (_t, tipo, entrada, campo) => {
    const e = await servicio.crearRegla(tipo, entrada, actor).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorDeValidacion);
    expect((e as ErrorDeValidacion).detalles[0]!.campo).toBe(campo);
    expect(reglas.reglas).toEqual([]);
    expect(bitacora.registros).toEqual([]);
  });

  it('CA-EXT-01: un campo con regla, o un tipo inexistente, se rechaza', async () => {
    await servicio.crearRegla('memo', etiqueta('asunto', 'Asunto:'), actor);
    await expect(
      servicio.crearRegla('memo', etiqueta('asunto', 'Otro:'), actor),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
    await expect(
      servicio.crearRegla('nada', etiqueta('asunto', 'A:'), actor),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(servicio.listarReglas('nada', false)).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(servicio.reglaPorId('memo', 'x')).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('CA-EXT-01: desactivar no borra; la regla desactivada sale solo con incluirInactivas', async () => {
    const r = await servicio.crearRegla('memo', etiqueta('asunto', 'Asunto:'), actor);
    const nueva = await servicio.editarRegla('memo', r.id, { activo: false }, actor);
    expect(nueva.activo).toBe(false);
    expect(reglas.reglas).toHaveLength(1);
    expect(await servicio.listarReglas('memo', false)).toEqual([]);
    expect(await servicio.listarReglas('memo', true)).toHaveLength(1);
    expect((await servicio.reglaPorId('memo', r.id)).activo).toBe(false);
    expect(bitacora.registros.map((x) => x.evento.accion)).toContain('regla_extraccion.desactivar');
  });

  it('CA-EXT-01: editar cambia el método descartando el dato del anterior; el campo no cambia', async () => {
    const r = await servicio.crearRegla('memo', etiqueta('asunto', 'Asunto:'), actor);
    const e = await servicio.editarRegla(
      'memo',
      r.id,
      { metodo: 'PATRON', patron: 'Asunto:\\s*(.+)' },
      actor,
    );
    expect(e).toMatchObject({ metodo: 'PATRON', etiqueta: null, patron: 'Asunto:\\s*(.+)' });
    expect(bitacora.registros.at(-1)!.evento.accion).toBe('regla_extraccion.editar');
    await expect(
      servicio.editarRegla('memo', r.id, { campo: 'otro' }, actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.editarRegla('memo', r.id, { metodo: 'ETIQUETA' }, actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.editarRegla('memo', r.id, { activo: 'si' as never }, actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.editarRegla('memo', 'nada', { activo: false }, actor),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('CA-EXT-01: un cambio que no cambia nada no deja evento', async () => {
    const r = await servicio.crearRegla('memo', etiqueta('asunto', 'Asunto:'), actor);
    const antes = bitacora.registros.length;
    await servicio.editarRegla('memo', r.id, { etiqueta: 'Asunto:' }, actor);
    expect(bitacora.registros).toHaveLength(antes);
  });
});

describe('extracción desde un PDF (BR-05, BR-06, BR-25)', () => {
  const pedir = (extra: Partial<Parameters<typeof servicio.extraer>[0]> = {}) =>
    servicio.extraer(
      {
        categoria: 'ADMINISTRATIVO',
        tipoDocumentoId: 'memo',
        nombre: 'memo-dg.pdf',
        bytes: PDF,
        ...extra,
      },
      actor,
    );

  it('CA-EXT-02: prellena los campos con regla y no escribe nada', async () => {
    texto =
      'De: Dirección General\nPara: Legal\nAsunto: Revisión de contrato\nDescripción: Solicita revisión';
    for (const [campo, e] of [
      ['remitente', 'De:'],
      ['destinatario', 'Para:'],
      ['asunto', 'Asunto:'],
      ['descripcion', 'Descripción:'],
    ] as const)
      await servicio.crearRegla('memo', etiqueta(campo, e), actor);
    const eventosAntes = bitacora.registros.length;

    const r = await pedir();
    expect(r.valores).toEqual({
      remitente: 'Dirección General',
      destinatario: 'Legal',
      asunto: 'Revisión de contrato',
      descripcion: 'Solicita revisión',
    });
    expect(r.camposNoEncontrados).toEqual([]);
    expect(r.pdfOrigen).toEqual({
      nombre: 'memo-dg.pdf',
      sha256: 'a'.repeat(64),
      firma: 'firma:memo-dg.pdf:ana:2026-12-13T10:00:00.000Z',
    });
    expect(r.advertencias).toEqual([]);
    expect(bitacora.registros).toHaveLength(eventosAntes);
  });

  it('CA-EXT-03: un campo sin regla o sin valor queda vacío y se avisa', async () => {
    texto = 'Asunto: Revisión';
    await servicio.crearRegla('memo', etiqueta('asunto', 'Asunto:'), actor);
    await servicio.crearRegla('memo', etiqueta('remitente', 'De:'), actor);
    const r = await pedir();
    expect(r.valores).toEqual({ asunto: 'Revisión' });
    expect(r.camposNoEncontrados).toEqual(['remitente']);
  });

  it('CA-EXT-03: un tipo sin reglas deja vacío todo el formulario y guarda nombre y hash', async () => {
    texto = 'Asunto: Revisión';
    const r = await pedir({ nombre: 'C:\\Users\\ana\\memo.pdf' });
    expect(r.valores).toEqual({});
    expect(r.pdfOrigen.nombre).toBe('memo.pdf');
    expect(r.pdfOrigen.sha256).toHaveLength(64);
  });

  it('CA-EXT-02: en un tipo de valor normaliza el monto, busca el tercero y llena datosExtra', async () => {
    catalogos.terceros.push({
      id: 'ter-1',
      tipoIdentificacion: 'RUC',
      identificacion: 'RUC-1',
      razonSocial: 'Papelera Central S.A.',
      correo: null,
      telefono: null,
      activo: true,
    });
    texto = 'Total: B/. 1,500.00\nProveedor: ruc-1\nCentro de costo: CC-10';
    await servicio.crearRegla('oc', etiqueta('monto', 'Total:'), actor);
    await servicio.crearRegla('oc', etiqueta('tercero_id', 'Proveedor:'), actor);
    await servicio.crearRegla('oc', etiqueta('centro_costo', 'Centro de costo:'), actor);
    const r = await pedir({ categoria: 'VALOR', tipoDocumentoId: 'oc' });
    expect(r.valores).toEqual({
      monto: '1500.00',
      terceroId: 'ter-1',
      datosExtra: { centro_costo: 'CC-10' },
    });
  });

  it('CA-EXT-03: un tercero inexistente o inactivo no se propone', async () => {
    texto = 'Proveedor: RUC-999';
    await servicio.crearRegla('oc', etiqueta('tercero_id', 'Proveedor:'), actor);
    const r = await pedir({ categoria: 'VALOR', tipoDocumentoId: 'oc' });
    expect(r.valores).toEqual({});
    expect(r.camposNoEncontrados).toEqual(['terceroId']);
  });

  it('CA-EXT-02: un valor que no pasa la validación va a observaciones y no se propone', async () => {
    texto = 'Total: 12.345';
    await servicio.crearRegla('oc', etiqueta('monto', 'Total:'), actor);
    const r = await pedir({ categoria: 'VALOR', tipoDocumentoId: 'oc' });
    expect(r.valores).toEqual({});
    expect(r.observaciones).toEqual([
      { campo: 'monto', valorOriginal: '12.345', mensaje: expect.any(String) },
    ]);
  });

  it('CA-EXT-01: una regla desactivada o de un campo desactivado no se aplica', async () => {
    texto = 'Asunto: Hola\nCentro de costo: CC-1';
    const r1 = await servicio.crearRegla('oc', etiqueta('centro_costo', 'Centro de costo:'), actor);
    expect((await pedir({ categoria: 'VALOR', tipoDocumentoId: 'oc' })).valores.datosExtra).toEqual(
      {
        centro_costo: 'CC-1',
      },
    );
    tipos.campos[0]!.activo = false;
    expect(await pedir({ categoria: 'VALOR', tipoDocumentoId: 'oc' })).toMatchObject({
      valores: {},
      camposNoEncontrados: [],
    });
    tipos.campos[0]!.activo = true;
    await servicio.editarRegla('oc', r1.id, { activo: false }, actor);
    expect((await pedir({ categoria: 'VALOR', tipoDocumentoId: 'oc' })).valores).toEqual({});
  });

  it('CA-EXT-04: un PDF sin texto seleccionable responde la regla BR-06', async () => {
    texto = '  \n ';
    const e = await pedir().catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorDeRegla);
    expect((e as ErrorDeRegla).regla).toBe('BR-06');
    expect((e as Error).message).toMatch(/texto seleccionable/);
  });

  it('CA-EXT-05: rechaza lo que no es PDF (415) y lo que supera el máximo (413)', async () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
    expect(await pedir({ bytes: jpg }).catch((x: unknown) => x)).toMatchObject({
      motivo: 'NO_SOPORTADO',
    });
    texto = 'ROTO';
    expect(await pedir().catch((x: unknown) => x)).toBeInstanceOf(ErrorDeArchivo);
    texto = 'x';
    maxMb = 1;
    const grande = new Uint8Array(1024 * 1024 + 1);
    grande.set(PDF);
    expect(await pedir({ bytes: grande }).catch((x: unknown) => x)).toMatchObject({
      motivo: 'DEMASIADO_GRANDE',
    });
    maxMb = 2;
    expect((await pedir({ bytes: grande })).pdfOrigen.nombre).toBe('memo-dg.pdf');
  });

  it('CA-EXT-06: el tipo debe existir, ser de la categoría de la ruta y estar activo (BR-10, BR-23)', async () => {
    texto = 'x';
    await expect(pedir({ tipoDocumentoId: 'nada' })).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(pedir({ categoria: 'VALOR' })).rejects.toBeInstanceOf(ErrorNoEncontrado);
    tipos.tipos[0]!.activo = false;
    expect(await pedir().catch((x: unknown) => x)).toMatchObject({ regla: 'BR-23' });
  });
});
