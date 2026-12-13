import { inspect } from 'node:util';
import { asc } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ContextoAuditoria, EventoNuevo } from '../../src/aplicacion/bitacora/puertos.js';
import { calcularHash, HASH_INICIAL } from '../../src/dominio/bitacora/cadena.js';
import type { EventoSellable, Json } from '../../src/dominio/bitacora/evento.js';
import { crearBitacoraPg } from '../../src/infraestructura/db/bitacora-pg.js';
import { crearConexion } from '../../src/infraestructura/db/conexion.js';
import { bitacora } from '../../src/infraestructura/db/esquema.js';
import { crearUnidadDeTrabajo } from '../../src/infraestructura/db/unidad-de-trabajo.js';
import { RelojFalso } from '../falsos/reloj-falso.js';
import { consultar, crearBaseDeWorker } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let conexion: ReturnType<typeof crearConexion>;
const reloj = new RelojFalso(new Date('2026-12-10T14:05:09.007Z'));

const contexto: ContextoAuditoria = { ip: '203.0.113.7', userAgent: 'prueba', requestId: 'r-1' };
const evento: EventoNuevo = {
  usuarioId: null,
  accion: 'usuario.crear',
  entidad: 'usuario',
  entidadId: '0193b5a0-0000-7000-8000-000000000001',
};

type Fila = {
  id: string;
  ocurrido_en: Date;
  usuario_id: string | null;
  accion: string;
  entidad: string;
  entidad_id: string;
  documento_id: string | null;
  antes: Json | null;
  despues: Json | null;
  ip: string | null;
  user_agent: string | null;
  hash_anterior: string;
  hash: string;
};

/** Lo que hará #25: leer las filas, tal como las devuelve la base, en el orden de la cadena. */
async function leerFilas(): Promise<Fila[]> {
  return (await consultar(base.urlApp, 'SELECT * FROM bitacora ORDER BY id')) as Fila[];
}

function comoEvento(fila: Fila): EventoSellable {
  return {
    ocurridoEn: fila.ocurrido_en,
    usuarioId: fila.usuario_id,
    accion: fila.accion,
    entidad: fila.entidad,
    entidadId: fila.entidad_id,
    documentoId: fila.documento_id,
    antes: fila.antes,
    despues: fila.despues,
    ip: fila.ip,
    userAgent: fila.user_agent,
  };
}

/** Recalcula cada hash desde las filas leídas y comprueba el encadenado. */
function verificarCadena(filas: Fila[]) {
  let anterior = HASH_INICIAL;
  for (const fila of filas) {
    expect(fila.hash_anterior).toBe(anterior);
    expect(fila.hash).toBe(calcularHash(anterior, comoEvento(fila)));
    anterior = fila.hash;
  }
}

function registrarSolo(e: EventoNuevo = evento, c: ContextoAuditoria = contexto) {
  const unidad = crearUnidadDeTrabajo(conexion.$client);
  const bitacora = crearBitacoraPg(reloj);
  return unidad.ejecutar((tx) => bitacora.registrar(tx, e, c));
}

beforeEach(async () => {
  // Cada prueba parte de una bitácora vacía: no se puede vaciar (BR-71).
  base = await crearBaseDeWorker();
  conexion = crearConexion(base.urlApp);
});

afterEach(async () => {
  await conexion.$client.end();
});

describe('BR-71: bitácora de solo inserción (docs/06 §8.7)', () => {
  it('CA-BIT-02: sgd_app inserta y lee, pero no puede modificar ni borrar', async () => {
    await registrarSolo();

    expect(await leerFilas()).toHaveLength(1);
    await expect(consultar(base.urlApp, "UPDATE bitacora SET accion = 'x'")).rejects.toMatchObject({
      code: '42501',
    });
    await expect(consultar(base.urlApp, 'DELETE FROM bitacora')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(consultar(base.urlApp, 'TRUNCATE bitacora')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it.each(["UPDATE bitacora SET accion = 'x'", 'DELETE FROM bitacora', 'TRUNCATE bitacora'])(
    'BR-71: el trigger rechaza %j aunque lo intente el dueño',
    async (sentencia) => {
      await registrarSolo();

      await expect(consultar(base.urlOwner, sentencia)).rejects.toThrow(/solo inserción/);
      expect(await leerFilas()).toHaveLength(1);
    },
  );

  it('CA-BIT-02: sgd_app solo lee, inserta sin el id y usa la secuencia', async () => {
    const tabla = await consultar(
      base.urlOwner,
      `SELECT privilege_type FROM information_schema.table_privileges
       WHERE table_name = 'bitacora' AND grantee = 'sgd_app' ORDER BY privilege_type`,
    );
    const columnas = await consultar(
      base.urlOwner,
      `SELECT privilege_type, string_agg(column_name, ',' ORDER BY column_name) AS columnas
       FROM information_schema.column_privileges
       WHERE table_name = 'bitacora' AND grantee = 'sgd_app'
       GROUP BY privilege_type ORDER BY privilege_type`,
    );
    const secuencia = await consultar(
      base.urlOwner,
      `SELECT has_sequence_privilege('sgd_app', 'bitacora_id_seq', 'USAGE') AS uso,
              has_sequence_privilege('sgd_app', 'bitacora_id_seq', 'UPDATE') AS cambio`,
    );

    const sinId =
      'accion,antes,despues,documento_id,entidad,entidad_id,hash,hash_anterior,ip,ocurrido_en,user_agent,usuario_id';
    expect(tabla).toEqual([{ privilege_type: 'SELECT' }]);
    expect(columnas).toEqual([
      { privilege_type: 'INSERT', columnas: sinId },
      // Del SELECT sobre la tabla completa: aquí sí está el id.
      { privilege_type: 'SELECT', columnas: expect.stringContaining(',id,') },
    ]);
    expect(secuencia).toEqual([{ uso: true, cambio: false }]);
  });

  it('BR-71: sgd_app no puede elegir el id, que chocaría con la secuencia', async () => {
    await expect(
      consultar(
        base.urlApp,
        `INSERT INTO bitacora (id, ocurrido_en, accion, entidad, entidad_id, hash_anterior, hash)
         VALUES (1, now(), 'x', 'x', 'x', '${'1'.repeat(64)}', '${'2'.repeat(64)}')`,
      ),
    ).rejects.toMatchObject({ code: '42501' });

    await registrarSolo();
    expect(await leerFilas()).toHaveLength(1);
  });

  it('CA-INF-02: UPDATE y DELETE sobre una fila de bitacora se rechazan y la tabla no cambia', async () => {
    await registrarSolo();
    const antes = await leerFilas();

    for (const sentencia of ["UPDATE bitacora SET accion = 'x'", 'DELETE FROM bitacora']) {
      await expect(consultar(base.urlApp, sentencia)).rejects.toMatchObject({ code: '42501' });
    }

    expect(await leerFilas()).toEqual(antes);
  });
});

describe('cadena de hash (BR-72)', () => {
  it('CA-BIT-03: tres eventos se encadenan desde 64 ceros y cada hash se recalcula desde las filas', async () => {
    const uaLargo = `Mozilla/5.0 ${'😀'.repeat(300)}`;
    await registrarSolo(
      {
        usuarioId: '0193B5A0-0000-7000-8000-0000000000AA',
        accion: 'usuario.bloquear',
        entidad: 'usuario',
        entidadId: '0193b5a0-0000-7000-8000-0000000000aa',
        antes: { intentos_fallidos: 4, bloqueado_hasta: null },
        despues: {
          intentos_fallidos: 5,
          bloqueado_hasta: '2026-12-10T14:20:09.007Z',
          detalle: { lista: [1, 0.1, 1e21, -0, 'é'], vacio: {}, sí: true },
        },
      },
      { ip: '[2001:0DB8:0000::0001]:443', userAgent: uaLargo, requestId: null },
    );
    reloj.fijar(new Date('2026-12-10T14:05:10Z'));
    await registrarSolo(
      { ...evento, antes: undefined, despues: null },
      { ip: 'no es una ip', userAgent: null, requestId: null },
    );
    reloj.fijar(new Date('2026-12-10T14:05:10.999Z'));
    await registrarSolo(
      {
        ...evento,
        documentoId: '0193B5A0-0000-7000-8000-0000000000BB',
        antes: { 'cla\u0000ve': 'a\u0000b', texto: 'x\uD800y', [`z${'\uDC00'}`]: [{ b: 2, a: 1 }] },
      },
      { ip: '::FFFF:10.0.0.1', userAgent: 'nul\u0000aquí', requestId: null },
    );

    const filas = await leerFilas();

    expect(filas).toHaveLength(3);
    expect(filas[0]!.hash_anterior).toBe(HASH_INICIAL);
    verificarCadena(filas);
    // Se guarda lo mismo que se selló: forma canónica, recortado y limpio.
    expect(filas.map((fila) => fila.ip)).toEqual(['2001:db8::1', null, '::ffff:10.0.0.1']);
    expect(Array.from(filas[0]!.user_agent!)).toHaveLength(255);
    expect(filas[0]!.usuario_id).toBe('0193b5a0-0000-7000-8000-0000000000aa');
    expect(filas[1]!.antes).toBeNull();
    expect(filas[2]!.antes).toEqual({
      clave: 'ab',
      texto: 'x�y',
      'z�': [{ a: 1, b: 2 }],
    });
    expect(filas[2]!.user_agent).toBe('nulaquí');
    expect(filas.map((fila) => fila.ocurrido_en.toISOString())).toEqual([
      '2026-12-10T14:05:09.007Z',
      '2026-12-10T14:05:10.000Z',
      '2026-12-10T14:05:10.999Z',
    ]);
  });

  it('CA-BIT-03: 50 registros en paralelo no repiten hash_anterior y la cadena queda íntegra', async () => {
    const registros = await Promise.allSettled(
      Array.from({ length: 50 }, (_, i) => registrarSolo({ ...evento, entidadId: `e-${i}` })),
    );

    expect(registros.filter((r) => r.status === 'rejected')).toEqual([]);
    const filas = await leerFilas();
    expect(filas).toHaveLength(50);
    expect(new Set(filas.map((fila) => fila.hash_anterior)).size).toBe(50);
    verificarCadena(filas);
  });

  it('BR-72: la cadena también se recalcula leyendo las filas con Drizzle', async () => {
    await registrarSolo({
      ...evento,
      antes: { n: '123', b: 'true', s: '"x"' },
      despues: ['1', 'null'],
    });
    await registrarSolo({ ...evento, antes: [], despues: {} });

    const filas = await conexion.select().from(bitacora).orderBy(asc(bitacora.id));

    expect(filas).toHaveLength(2);
    let anterior = HASH_INICIAL;
    for (const fila of filas) {
      expect(fila.hash).toBe(calcularHash(anterior, fila));
      anterior = fila.hash;
    }
    expect(filas[0]!.antes).toEqual({ n: '123', b: 'true', s: '"x"' });
  });

  it.each<unknown>(['123', 'true', 'texto', 7, true])(
    'BR-72: antes o despues %j, que no es objeto ni arreglo, se rechaza sin guardar nada',
    async (valor) => {
      await expect(registrarSolo({ ...evento, antes: valor as never })).rejects.toThrow(
        /objeto o un arreglo/,
      );
      await expect(registrarSolo({ ...evento, despues: valor as never })).rejects.toThrow(
        /objeto o un arreglo/,
      );
      expect(await leerFilas()).toEqual([]);
    },
  );

  it('BR-72: accion, entidad y entidad_id se guardan sin NUL ni sustitutos sueltos, como se sellaron', async () => {
    await registrarSolo({
      ...evento,
      accion: 'usuario.cr\u0000ear',
      entidad: 'usua\uD800rio',
      entidadId: 'id\u0000-\uDC00',
    });

    const filas = await leerFilas();
    expect(
      filas.map(({ accion, entidad, entidad_id }) => ({ accion, entidad, entidad_id })),
    ).toEqual([{ accion: 'usuario.crear', entidad: 'usua�rio', entidad_id: 'id-�' }]);
    verificarCadena(filas);
  });

  it('BR-72: la base rechaza dos eventos con el mismo hash_anterior', async () => {
    await registrarSolo();

    await expect(
      consultar(
        base.urlOwner,
        `INSERT INTO bitacora (ocurrido_en, accion, entidad, entidad_id, hash_anterior, hash)
         VALUES (now(), 'x', 'x', 'x', '${HASH_INICIAL}', '${'1'.repeat(64)}')`,
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });
});

describe('fallos al registrar', () => {
  it('TEC: el error no lleva la consulta, sus parámetros ni una causa que los contenga', async () => {
    const fallo = await registrarSolo({
      ...evento,
      accion: 'x'.repeat(51),
      antes: { nota: 'dato-sensible-xyz' },
    }).catch((error: unknown) => error);

    expect(fallo).toBeInstanceOf(Error);
    expect(fallo).toMatchObject({ codigo: '22001' });
    expect((fallo as Error).cause).toBeUndefined();
    expect(inspect(fallo, { depth: Infinity })).not.toMatch(
      /dato-sensible-xyz|insert|select|xxxxx/i,
    );
  });
});
