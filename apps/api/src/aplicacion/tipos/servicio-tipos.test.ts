import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RepositorioTiposEnMemoria } from '../../../test/falsos/repositorio-tipos-en-memoria.js';
import { ErrorDeValidacion, ErrorDuplicado, ErrorNoEncontrado } from '../errores.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import { crearServicioTipos } from './servicio-tipos.js';

const actor: Actor = {
  usuarioId: 'admin',
  contexto: { ip: null, userAgent: null, requestId: null },
};
let repo: RepositorioTiposEnMemoria;
let bitacora: BitacoraEnMemoria;
let servicio: ReturnType<typeof crearServicioTipos>;
let n: number;
const acciones = () => bitacora.registros.map((r) => r.evento.accion);

beforeEach(() => {
  repo = new RepositorioTiposEnMemoria();
  bitacora = new BitacoraEnMemoria();
  n = 0;
  servicio = crearServicioTipos({
    unidadDeTrabajo: bitacora,
    bitacora,
    repositorio: repo,
    nuevoId: () => `id-${++n}`,
  });
});

const administrativo = (extra = {}) => ({
  categoria: 'ADMINISTRATIVO' as const,
  codigo: 'circ',
  nombre: 'Circular',
  confidencialPorDefecto: false,
  ...extra,
});
const valor = (extra = {}) => ({
  categoria: 'VALOR' as const,
  codigo: 'oc',
  nombre: 'Orden de compra',
  confidencialPorDefecto: false,
  claseValor: 'ORDEN_COMPRA' as const,
  ...extra,
});
const campo = (extra = {}) => ({
  clave: 'numero_externo',
  etiqueta: 'N.º de oficio externo',
  tipoDato: 'texto' as const,
  obligatorio: true,
  orden: 1,
  ...extra,
});

describe('tipos de documento (BR-10, BR-11, BR-24, BR-63)', () => {
  it('CA-TIP-01: crea un tipo con su categoría y lo deja en la bitácora', async () => {
    const tipo = await servicio.crearTipo(administrativo(), actor);

    expect(tipo).toMatchObject({
      id: 'id-1',
      categoria: 'ADMINISTRATIVO',
      codigo: 'CIRC',
      claseValor: null,
      activo: true,
    });
    expect(acciones()).toEqual(['tipo.crear']);
    expect(await servicio.listarTipos({ categoria: 'VALOR' })).toEqual([]);
    expect(await servicio.listarTipos({ categoria: 'ADMINISTRATIVO' })).toHaveLength(1);
  });

  it('CA-TIP-01: un código repetido responde duplicado y uno mal formado, validación', async () => {
    await servicio.crearTipo(administrativo(), actor);
    await expect(servicio.crearTipo(administrativo(), actor)).rejects.toBeInstanceOf(
      ErrorDuplicado,
    );
    await expect(
      servicio.crearTipo(administrativo({ codigo: '1 x' }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.crearTipo(administrativo({ codigo: 'OK', nombre: ' ' }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.crearTipo(administrativo({ codigo: 'OK', categoria: 'OTRA' }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.crearTipo(
        administrativo({ codigo: 'OK', confidencialPorDefecto: 'si' as never }),
        actor,
      ),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
  });

  it('CA-TIP-02: la categoría y el código de un tipo no cambian', async () => {
    const memo = await servicio.crearTipo(administrativo({ codigo: 'MEMO' }), actor);
    for (const cambio of [{ categoria: 'VALOR' }, { codigo: 'OTRO' }]) {
      await expect(servicio.editarTipo(memo.id, cambio, actor)).rejects.toMatchObject({
        detalles: [{ codigo: 'no_permitido' }],
      });
    }
    expect((await servicio.tipoPorId(memo.id)).categoria).toBe('ADMINISTRATIVO');
  });

  it('CA-TIP-12: un tipo de valor declara una de las clases y uno administrativo no la lleva', async () => {
    const cobro = await servicio.crearTipo(valor({ codigo: 'COB', claseValor: 'COBRO' }), actor);
    expect(cobro.claseValor).toBe('COBRO');
    await expect(
      servicio.crearTipo(valor({ codigo: 'FAC', claseValor: undefined }), actor),
    ).rejects.toMatchObject({ detalles: [{ campo: 'claseValor' }] });
    await expect(
      servicio.crearTipo(valor({ codigo: 'DON', claseValor: 'DONACION' as never }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.crearTipo(administrativo({ claseValor: 'COBRO' as never }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    // La clase de un tipo de valor se puede cambiar; la de uno administrativo, no existe.
    expect((await servicio.editarTipo(cobro.id, { claseValor: 'OTRO' }, actor)).claseValor).toBe(
      'OTRO',
    );
    await expect(servicio.editarTipo(cobro.id, { claseValor: null }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    const memo = await servicio.crearTipo(administrativo(), actor);
    await expect(
      servicio.editarTipo(memo.id, { claseValor: 'COBRO' }, actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
  });

  it('CA-TIP-13: marcar un tipo confidencial por defecto deja antes y después en la bitácora', async () => {
    const ofi = await servicio.crearTipo(administrativo({ codigo: 'OFI' }), actor);
    await servicio.editarTipo(ofi.id, { confidencialPorDefecto: true }, actor);

    expect(acciones()).toEqual(['tipo.crear', 'tipo.editar']);
    const { antes, despues } = bitacora.registros[1]!.evento;
    expect(antes).toMatchObject({ confidencialPorDefecto: false });
    expect(despues).toMatchObject({ confidencialPorDefecto: true });
  });

  it('CA-TIP-11: desactivar un tipo lo registra y no cambiar nada no deja evento', async () => {
    const ofi = await servicio.crearTipo(administrativo({ codigo: 'OFI' }), actor);
    await servicio.editarTipo(ofi.id, { nombre: 'Circular' }, actor);
    expect(acciones()).toEqual(['tipo.crear']);
    expect((await servicio.editarTipo(ofi.id, { activo: false }, actor)).activo).toBe(false);
    expect(acciones()).toEqual(['tipo.crear', 'tipo.desactivar']);
    expect(await servicio.listarTipos({ activo: true })).toEqual([]);
    await expect(servicio.tipoPorId('nada')).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(servicio.editarTipo('nada', { nombre: 'x' }, actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });
});

describe('subtipos (BR-15, BR-23)', () => {
  it('CA-TIP-03: no se crea un subtipo en un tipo administrativo (BR-15)', async () => {
    const memo = await servicio.crearTipo(administrativo({ codigo: 'MEMO' }), actor);
    await expect(
      servicio.crearSubtipo(memo.id, { codigo: 'URGENTE', nombre: 'Urgente' }, actor),
    ).rejects.toMatchObject({
      regla: 'BR-15',
      message: 'Los subtipos solo existen en tipos de valor.',
    });
  });

  it('CA-TIP-03: se crea un subtipo en un tipo de valor, sin repetir código', async () => {
    const oc = await servicio.crearTipo(valor(), actor);
    const sub = await servicio.crearSubtipo(
      oc.id,
      { codigo: 'consumibles', nombre: 'Consumibles' },
      actor,
    );
    expect(sub).toMatchObject({ codigo: 'CONSUMIBLES', tipoDocumentoId: oc.id, activo: true });
    expect(acciones()).toContain('subtipo.crear');
    await expect(
      servicio.crearSubtipo(oc.id, { codigo: 'CONSUMIBLES', nombre: 'Otro' }, actor),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
    await expect(
      servicio.crearSubtipo(oc.id, { codigo: '!', nombre: 'Otro' }, actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.crearSubtipo('nada', { codigo: 'X1', nombre: 'Otro' }, actor),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
    expect(await servicio.listarSubtipos(oc.id)).toHaveLength(1);
    await expect(servicio.listarSubtipos('nada')).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('CA-TIP-11: desactivar un subtipo lo registra; el código no se cambia', async () => {
    const oc = await servicio.crearTipo(valor(), actor);
    const sub = await servicio.crearSubtipo(oc.id, { codigo: 'SERV', nombre: 'Servicios' }, actor);

    await expect(
      servicio.editarSubtipo(oc.id, sub.id, { codigo: 'X' }, actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    const editado = await servicio.editarSubtipo(
      oc.id,
      sub.id,
      { nombre: 'Servicios generales', activo: false },
      actor,
    );
    expect(editado).toMatchObject({ nombre: 'Servicios generales', activo: false });
    expect(acciones()).toEqual([
      'tipo.crear',
      'subtipo.crear',
      'subtipo.editar',
      'subtipo.desactivar',
    ]);
    await expect(
      servicio.editarSubtipo(oc.id, 'otro', { nombre: 'x' }, actor),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
    expect(await servicio.editarSubtipo(oc.id, sub.id, {}, actor)).toEqual(editado);
  });
});

describe('campos adicionales (BR-18 a BR-22)', () => {
  let ofi: string;
  beforeEach(async () => {
    ofi = (await servicio.crearTipo(administrativo({ codigo: 'OFI' }), actor)).id;
  });

  it('CA-TIP-04: crea un campo obligatorio con su orden y lo deja en la bitácora', async () => {
    const c = await servicio.crearCampo(ofi, campo(), actor);
    expect(c).toMatchObject({
      clave: 'numero_externo',
      tipoDato: 'texto',
      obligatorio: true,
      orden: 1,
      opciones: null,
      validacion: null,
      activo: true,
    });
    expect(acciones()).toEqual(['tipo.crear', 'campo.crear']);
    expect(await servicio.listarCampos(ofi, false)).toHaveLength(1);
    await expect(servicio.listarCampos('nada', false)).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('CA-TIP-04: sin orden, el campo queda al final', async () => {
    await servicio.crearCampo(ofi, campo({ orden: undefined }), actor);
    const segundo = await servicio.crearCampo(
      ofi,
      campo({ clave: 'otro', orden: undefined }),
      actor,
    );
    expect(segundo.orden).toBe(2);
  });

  it.each(['texto', 'texto_largo', 'numero', 'decimal', 'fecha', 'booleano'])(
    'CA-TIP-05: el tipo de dato %s se acepta',
    async (tipoDato) => {
      const c = await servicio.crearCampo(ofi, campo({ tipoDato }), actor);
      expect(c.tipoDato).toBe(tipoDato);
    },
  );

  it.each(['lista', 'lista_multiple'])('CA-TIP-05: %s se acepta con opciones', async (tipoDato) => {
    const c = await servicio.crearCampo(
      ofi,
      campo({ tipoDato, opciones: [{ valor: 'A', etiqueta: 'Opción A' }] }),
      actor,
    );
    expect(c.opciones).toEqual([{ valor: 'A', etiqueta: 'Opción A' }]);
  });

  it('CA-TIP-05: un tipo de dato desconocido y una lista sin opciones se rechazan', async () => {
    await expect(
      servicio.crearCampo(ofi, campo({ tipoDato: 'imagen' as never }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.crearCampo(ofi, campo({ tipoDato: 'lista' }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.crearCampo(ofi, campo({ tipoDato: 'lista', opciones: [] }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.crearCampo(ofi, campo({ opciones: [{ valor: 'A', etiqueta: 'A' }] }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
  });

  it('CA-TIP-05: las opciones tienen valor y etiqueta y no se repiten', async () => {
    const lista = (opciones: unknown) =>
      servicio.crearCampo(ofi, campo({ tipoDato: 'lista', opciones: opciones as never }), actor);
    await expect(lista([{ valor: '', etiqueta: 'A' }])).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(lista([{ valor: 'A' }])).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(lista([null])).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      lista([
        { valor: 'A', etiqueta: 'A' },
        { valor: 'A', etiqueta: 'B' },
      ]),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
  });

  it('CA-TIP-06: la clave es única en el tipo y se puede repetir en otro', async () => {
    await servicio.crearCampo(ofi, campo({ clave: 'prioridad' }), actor);
    await expect(
      servicio.crearCampo(ofi, campo({ clave: 'prioridad' }), actor),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
    const memo = await servicio.crearTipo(administrativo({ codigo: 'MEMO' }), actor);
    expect((await servicio.crearCampo(memo.id, campo({ clave: 'prioridad' }), actor)).clave).toBe(
      'prioridad',
    );
  });

  it.each([
    'remitente',
    'destinatario',
    'asunto',
    'monto',
    'tercero_id',
    'subtipo_documento_id',
    'descripcion',
    'fecha_vencimiento',
  ])('CA-TIP-07: la clave %s coincide con un campo base', async (clave) => {
    await expect(servicio.crearCampo(ofi, campo({ clave }), actor)).rejects.toMatchObject({
      regla: 'BR-20',
      message: 'La clave coincide con un campo base.',
    });
  });

  it.each(['Numero', '1abc', 'con-guion', 'con espacio', '', 'x'.repeat(51)])(
    'CA-TIP-06: la clave «%s» no es snake_case válido',
    async (clave) => {
      await expect(servicio.crearCampo(ofi, campo({ clave }), actor)).rejects.toBeInstanceOf(
        ErrorDeValidacion,
      );
    },
  );

  it('CA-TIP-08: la clave y el tipo de dato no cambian; la etiqueta sí', async () => {
    const c = await servicio.crearCampo(ofi, campo({ clave: 'centro_costo' }), actor);
    await expect(servicio.editarCampo(ofi, c.id, { clave: 'cc' }, actor)).rejects.toMatchObject({
      detalles: [{ campo: 'clave', codigo: 'no_permitido' }],
    });
    await expect(
      servicio.editarCampo(ofi, c.id, { tipoDato: 'numero' }, actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    const editado = await servicio.editarCampo(ofi, c.id, { etiqueta: 'Centro de costo' }, actor);
    expect(editado).toMatchObject({ clave: 'centro_costo', etiqueta: 'Centro de costo' });
  });

  it('CA-TIP-09: el campo se desactiva con el evento campo.desactivar y se conserva', async () => {
    const c = await servicio.crearCampo(
      ofi,
      campo({ clave: 'fecha_fin', tipoDato: 'fecha' }),
      actor,
    );
    const inactivo = await servicio.editarCampo(ofi, c.id, { activo: false }, actor);

    expect(inactivo.activo).toBe(false);
    expect(acciones()).toContain('campo.desactivar');
    expect(await servicio.listarCampos(ofi, false)).toEqual([]);
    expect(await servicio.listarCampos(ofi, true)).toHaveLength(1);
    await servicio.editarCampo(ofi, c.id, { activo: true }, actor);
    expect(acciones()).toContain('campo.activar');
  });

  it('CA-TIP-10: volver obligatorio un campo queda registrado como edición', async () => {
    const c = await servicio.crearCampo(
      ofi,
      campo({ clave: 'fecha_fin', tipoDato: 'fecha', obligatorio: false }),
      actor,
    );
    const nuevo = await servicio.editarCampo(ofi, c.id, { obligatorio: true }, actor);
    expect(nuevo.obligatorio).toBe(true);
    expect(acciones().at(-1)).toBe('campo.editar');
  });

  it('BR-18: edita opciones, validación, ayuda y orden con coherencia al tipo de dato', async () => {
    const lista = await servicio.crearCampo(
      ofi,
      campo({
        clave: 'forma_pago',
        tipoDato: 'lista_multiple',
        opciones: [{ valor: 'A', etiqueta: 'A' }],
      }),
      actor,
    );
    const editada = await servicio.editarCampo(
      ofi,
      lista.id,
      {
        opciones: [
          { valor: 'A', etiqueta: 'Efectivo' },
          { valor: 'B', etiqueta: 'Cheque' },
        ],
        ayuda: ' Una o más ',
        orden: 4,
      },
      actor,
    );
    expect(editada).toMatchObject({ ayuda: 'Una o más', orden: 4 });
    expect(editada.opciones).toHaveLength(2);
    await expect(
      servicio.editarCampo(ofi, lista.id, { opciones: [] }, actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(servicio.editarCampo(ofi, lista.id, { orden: 0 }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(
      servicio.editarCampo(ofi, lista.id, { obligatorio: 'si' as never }, actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(servicio.editarCampo(ofi, 'nada', { orden: 2 }, actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
    await expect(
      servicio.editarCampo('nada', lista.id, { orden: 2 }, actor),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
    expect(await servicio.editarCampo(ofi, lista.id, {}, actor)).toEqual(editada);
  });

  it('BR-19: la validación debe ser coherente con el tipo de dato', async () => {
    const con = (tipoDato: string, validacion: unknown) =>
      servicio.crearCampo(
        ofi,
        campo({ clave: `c_${n}`, tipoDato: tipoDato as never, validacion: validacion as never }),
        actor,
      );
    expect((await con('numero', { min: 1, max: 365 })).validacion).toEqual({ min: 1, max: 365 });
    expect((await con('texto', { longitudMax: 20, regex: '^[A-Z]+$' })).validacion).toEqual({
      longitudMax: 20,
      regex: '^[A-Z]+$',
    });
    expect((await con('texto', {})).validacion).toBeNull();
    expect((await con('fecha', null)).validacion).toBeNull();
    for (const [tipoDato, validacion] of [
      ['texto', { min: 1 }],
      ['numero', { regex: 'a' }],
      ['fecha', { min: 1 }],
      ['numero', { min: 5, max: 1 }],
      ['numero', { min: 'a' }],
      ['texto', { longitudMax: 0 }],
      ['texto', { longitudMax: 1.5 }],
      ['texto', { regex: '(' }],
      ['texto', { regex: 'a'.repeat(201) }],
      ['texto', { regex: '' }],
      ['texto', []],
      ['texto', 'x'],
    ] as const) {
      await expect(con(tipoDato, validacion)).rejects.toBeInstanceOf(ErrorDeValidacion);
    }
  });

  it('BR-18: reordena todos los campos del tipo y lo registra una sola vez', async () => {
    const a = await servicio.crearCampo(ofi, campo({ clave: 'a' }), actor);
    const b = await servicio.crearCampo(ofi, campo({ clave: 'b', orden: 2 }), actor);
    const c = await servicio.crearCampo(ofi, campo({ clave: 'c', orden: 3 }), actor);
    await servicio.editarCampo(ofi, c.id, { activo: false }, actor);

    const orden = await servicio.reordenarCampos(ofi, [c.id, a.id, b.id], actor);
    expect(orden.map((x) => [x.clave, x.orden])).toEqual([
      ['c', 1],
      ['a', 2],
      ['b', 3],
    ]);
    expect((await servicio.listarCampos(ofi, true)).map((x) => x.clave)).toEqual(['c', 'a', 'b']);
    expect(acciones().filter((x) => x === 'campo.reordenar')).toHaveLength(1);

    // Sin cambios, no hay evento.
    await servicio.reordenarCampos(ofi, [c.id, a.id, b.id], actor);
    expect(acciones().filter((x) => x === 'campo.reordenar')).toHaveLength(1);
  });

  it('BR-18: un reordenamiento incompleto, repetido o ajeno se rechaza', async () => {
    const a = await servicio.crearCampo(ofi, campo({ clave: 'a' }), actor);
    const b = await servicio.crearCampo(ofi, campo({ clave: 'b', orden: 2 }), actor);
    for (const orden of [[a.id], [a.id, a.id], [a.id, 'otro'], [a.id, b.id, 'otro']]) {
      await expect(servicio.reordenarCampos(ofi, orden, actor)).rejects.toBeInstanceOf(
        ErrorDeValidacion,
      );
    }
    await expect(servicio.reordenarCampos('nada', [], actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });

  it('BR-63: un tipo inexistente no admite campos', async () => {
    await expect(servicio.crearCampo('nada', campo(), actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
    await expect(servicio.crearCampo(ofi, campo({ etiqueta: '' }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(
      servicio.crearCampo(ofi, campo({ ayuda: 'x'.repeat(256) }), actor),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(servicio.crearCampo(ofi, campo({ orden: 40000 }), actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
  });
});
