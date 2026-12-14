import { Hono } from 'hono';
import { z } from 'zod';
import type { SelloFila } from '../../aplicacion/auditoria/puertos.js';
import type { ServicioAuditoria } from '../../aplicacion/auditoria/servicio-auditoria.js';
import { fechaEnPanama } from '../../dominio/documentos/plazo.js';
import type { Rbac } from '../middleware/rbac.js';
import { actorDe, validar } from './http.js';
import '../contexto-usuario.js';

const cuerpo = z.object({ sello: z.unknown().optional() });
const consulta = z.object({
  generadoDesde: z.coerce.date().optional(),
  generadoHasta: z.coerce.date().optional(),
});
const idSello = (texto: string) => {
  const n = Number(texto);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
};

const presentar = (s: SelloFila) => ({
  id: s.id,
  generadoEn: s.generadoEn.toISOString(),
  ultimoBitacoraId: s.ultimoBitacoraId,
  ultimoHash: s.ultimoHash,
  notificados: s.notificados.length,
});

/** docs/05 §5.14 y §6.8: verificación de integridad y sellos diarios (BR-71, BR-73, BR-75). */
export function crearRutasAuditoria({ requierePermiso }: Rbac, servicio: ServicioAuditoria): Hono {
  const rutas = new Hono();

  rutas.post(
    '/auditoria/bitacora/verificaciones',
    requierePermiso('AUDITORIA', 'VERIFICAR'),
    async (c) => {
      const entrada = validar(cuerpo, await c.req.json().catch(() => ({})));
      const r = await servicio.verificar(entrada, actorDe(c));
      return c.json({
        datos: {
          ...r,
          primerEventoInvalido: r.primerEventoInvalido,
          verificadoEn: r.verificadoEn.toISOString(),
        },
      });
    },
  );

  rutas.get('/auditoria/sellos', requierePermiso('AUDITORIA', 'VER'), async (c) => {
    const q = validar(consulta, c.req.query());
    const filas = await servicio.listarSellos({
      ...(q.generadoDesde && { generadoDesde: q.generadoDesde }),
      ...(q.generadoHasta && { generadoHasta: q.generadoHasta }),
    });
    return c.json({ datos: filas.map(presentar) });
  });

  rutas.get('/auditoria/sellos/:id', requierePermiso('AUDITORIA', 'VER'), async (c) =>
    c.json({ datos: presentar(await servicio.sello(idSello(c.req.param('id')))) }),
  );

  rutas.get(
    '/auditoria/sellos/:id/descarga',
    requierePermiso('AUDITORIA', 'VERIFICAR'),
    async (c) => {
      const s = await servicio.sello(idSello(c.req.param('id')));
      return new Response(
        JSON.stringify({
          generadoEn: s.generadoEn.toISOString(),
          ultimoBitacoraId: s.ultimoBitacoraId,
          ultimoHash: s.ultimoHash,
        }),
        {
          headers: {
            'Content-Type': 'application/json',
            'Content-Disposition': `attachment; filename="sello-${fechaEnPanama(s.generadoEn)}.json"`,
          },
        },
      );
    },
  );

  return rutas;
}
