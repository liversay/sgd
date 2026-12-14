import { describe, expect, it } from 'vitest';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { ActorDocumento } from '../documentos/servicio-documentos.js';
import { ErrorNoEncontrado } from '../errores.js';
import type { NotificacionFila, RepositorioNotificaciones } from './puertos.js';
import { crearServicioNotificaciones } from './servicio-notificaciones.js';

const actor = { usuarioId: 'u1' } as ActorDocumento;
const permisos = {} as PermisosEfectivos;
const aviso = (id: string, doc: string | null): NotificacionFila => ({
  id,
  tipo: 'ASIGNADO',
  leida: false,
  selloId: null,
  creadaEn: new Date(),
  documento: doc ? { id: doc, numero: doc, categoria: 'ADMINISTRATIVO' } : null,
  etapa: null,
});

function crear(filas: NotificacionFila[], ocultos: string[], propias = true) {
  const consultados: string[] = [];
  const repositorio: RepositorioNotificaciones = {
    listar: async () => filas,
    noLeidas: async () => filas,
    marcarLeida: async () => propias,
    marcarTodasLeidas: async () => 3,
  };
  const servicio = crearServicioNotificaciones({
    repositorio,
    detalleVisible: async (id) => {
      consultados.push(id);
      if (ocultos.includes(id)) throw new ErrorNoEncontrado('x');
      return {} as never;
    },
  });
  return { servicio, consultados };
}

describe('TEC: notificaciones (BR-48, BR-62)', () => {
  it('omite los avisos de documentos que no puede ver y consulta cada documento una vez', async () => {
    const { servicio, consultados } = crear(
      [aviso('a', 'd1'), aviso('b', 'd1'), aviso('c', 'd2'), aviso('d', null)],
      ['d2'],
    );
    expect((await servicio.listar(actor, permisos, {})).map((x) => x.id)).toEqual(['a', 'b', 'd']);
    expect(consultados).toEqual(['d1', 'd2']);
    expect(await servicio.conteoNoLeidas(actor, permisos)).toBe(3);
  });

  it('propaga un error que no es de visibilidad', async () => {
    const repositorio = {
      listar: async () => [aviso('a', 'd1')],
    } as unknown as RepositorioNotificaciones;
    const s = crearServicioNotificaciones({
      repositorio,
      detalleVisible: async () => {
        throw new Error('falla');
      },
    });
    await expect(s.listar(actor, permisos, {})).rejects.toThrow('falla');
  });

  it('leer un aviso ajeno es 404 y leer todas devuelve la cantidad', async () => {
    await expect(crear([], [], false).servicio.leer('x', 'u1')).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
    await expect(crear([], []).servicio.leer('x', 'u1')).resolves.toBeUndefined();
    expect(await crear([], []).servicio.leerTodas('u1')).toBe(3);
  });
});
