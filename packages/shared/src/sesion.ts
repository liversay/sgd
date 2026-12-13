import { z } from 'zod';
import { accionSchema, alcanceOficinaSchema, categoriaSchema, moduloSchema } from './permisos.js';

// `GET /api/v1/sesion` (docs/05-api.md §5.1).
export const respuestaSesionSchema = z.object({
  datos: z.object({
    id: z.uuid(),
    nombreCompleto: z.string(),
    cargo: z.string().nullable(),
    area: z.object({ id: z.uuid(), codigo: z.string(), nombre: z.string() }).nullable(),
    /** Oficinas activas que jefatura el usuario. */
    esJefeDe: z.array(z.uuid()),
    /** Con una contraseña temporal, solo puede cambiarla. */
    debeCambiarContrasena: z.boolean(),
    roles: z.array(z.object({ id: z.uuid(), codigo: z.string(), nombre: z.string() })),
    /** Parámetros que usa la SPA (BR-90). */
    configuracion: z.object({
      zonaHoraria: z.string(),
      plazoOficinaDias: z.number(),
      semaforoPorcentajeAviso: z.number(),
      pdfMaxMb: z.number(),
    }),
    permisos: z.array(
      z.object({
        modulo: moduloSchema,
        accion: accionSchema,
        categoria: categoriaSchema.nullable(),
        tipoDocumentoId: z.string().nullable(),
        alcanceOficina: alcanceOficinaSchema,
      }),
    ),
  }),
});

export type RespuestaSesion = z.infer<typeof respuestaSesionSchema>;
