import { Hono } from 'hono';
import { z } from 'zod';
import type {
  EventoConsultado,
  FiltroBitacora,
  SelloFila,
} from '../../aplicacion/auditoria/puertos.js';
import type { ServicioAuditoria } from '../../aplicacion/auditoria/servicio-auditoria.js';
import type { EstadoProceso, MonitorProcesos } from '../../aplicacion/procesos.js';
import { fechaEnPanama } from '../../dominio/documentos/plazo.js';
import type { Rbac } from '../middleware/rbac.js';
import { actorDe, validar } from './http.js';
import '../contexto-usuario.js';

const cuerpo = z.object({ sello: z.unknown().optional() });
const consulta = z.object({
  generadoDesde: z.coerce.date().optional(),
  generadoHasta: z.coerce.date().optional(),
});
const consultaBitacora = z.object({
  usuarioId: z.uuid().optional(),
  entidad: z.string().trim().min(1).max(50).optional(),
  entidadId: z.string().trim().min(1).max(64).optional(),
  documentoId: z.uuid().optional(),
  numeroDocumento: z.string().trim().min(1).max(16).optional(),
  accion: z.string().trim().min(1).max(50).optional(),
  ocurridoDesde: z.coerce.date().optional(),
  ocurridoHasta: z.coerce.date().optional(),
  orden: z.enum(['asc', 'desc']).default('desc'),
  despuesDeId: z.coerce.number().int().min(0).optional(),
  limite: z.coerce.number().int().min(1).max(200).default(50),
});
const idSello = (texto: string) => {
  const n = Number(texto);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
};

const presentarEvento = (e: EventoConsultado, completo: boolean) => ({
  id: e.id,
  ocurridoEn: e.ocurridoEn.toISOString(),
  usuario: e.usuario,
  accion: e.accion,
  entidad: e.entidad,
  entidadId: e.entidadId,
  documento: e.documentoId ? { id: e.documentoId, numero: e.documentoNumero } : null,
  ...(completo && {
    antes: e.antes,
    despues: e.despues,
    ip: e.ip,
    userAgent: e.userAgent,
    hashAnterior: e.hashAnterior,
    hash: e.hash,
  }),
});

const presentar = (s: SelloFila) => ({
  id: s.id,
  generadoEn: s.generadoEn.toISOString(),
  ultimoBitacoraId: s.ultimoBitacoraId,
  ultimoHash: s.ultimoHash,
  notificados: s.notificados.length,
});

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const presentarProceso = (p: EstadoProceso) => ({
  nombre: p.nombre,
  situacion: p.situacion,
  intervaloMinutos: p.intervaloMs / 60_000,
  ultimoInicio: iso(p.ultimoInicio),
  ultimoExito: iso(p.ultimoExito),
  ultimoFallo: iso(p.ultimoFallo),
  ultimoError: p.ultimoError,
  ultimaDuracionMs: p.ultimaDuracionMs,
  ejecuciones: p.ejecuciones,
  fallos: p.fallos,
});

/** docs/05 §5.14 y §6.8: verificación de integridad y sellos diarios (BR-71, BR-73, BR-75). */
export function crearRutasAuditoria(
  { requierePermiso }: Rbac,
  servicio: ServicioAuditoria,
  procesos?: Pick<MonitorProcesos, 'estado'>,
): Hono {
  const rutas = new Hono();

  // docs/13 fase 4: cómo les va al job de plazos y al sello desde que arrancó la API.
  rutas.get('/auditoria/procesos', requierePermiso('AUDITORIA', 'VER'), (c) =>
    c.json({ datos: (procesos?.estado() ?? []).map(presentarProceso) }),
  );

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

  const filtroDe = (consulta: z.infer<typeof consultaBitacora>): FiltroBitacora => {
    const campos = [
      'usuarioId',
      'entidad',
      'entidadId',
      'documentoId',
      'numeroDocumento',
      'accion',
      'ocurridoDesde',
      'ocurridoHasta',
    ] as const;
    return Object.fromEntries(
      campos.filter((k) => consulta[k] !== undefined).map((k) => [k, consulta[k]]),
    );
  };

  // `/exportar` va antes que `/:id`.
  rutas.get('/auditoria/bitacora/exportar', requierePermiso('AUDITORIA', 'EXPORTAR'), async (c) => {
    const q = validar(consultaBitacora, c.req.query());
    const flujo = await servicio.exportar(filtroDe(q), actorDe(c));
    return new Response(flujo, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="bitacora.csv"',
      },
    });
  });

  rutas.get('/auditoria/bitacora', requierePermiso('AUDITORIA', 'VER'), async (c) => {
    const q = validar(consultaBitacora, c.req.query());
    const r = await servicio.consultar(filtroDe(q), {
      orden: q.orden,
      limite: q.limite,
      ...(q.despuesDeId !== undefined && { despuesDeId: q.despuesDeId }),
    });
    return c.json({
      datos: r.eventos.map((e) => presentarEvento(e, false)),
      siguiente: r.siguiente,
    });
  });

  rutas.get('/auditoria/bitacora/:id', requierePermiso('AUDITORIA', 'VER'), async (c) =>
    c.json({ datos: presentarEvento(await servicio.evento(idSello(c.req.param('id'))), true) }),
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
