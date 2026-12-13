import { z } from 'zod';
import { accionSchema, alcanceOficinaSchema, categoriaSchema, moduloSchema } from './permisos.js';

// `GET /api/v1/sesion` (docs/05-api.md §5.1). La oficina llega con #17.
export const respuestaSesionSchema = z.object({
  datos: z.object({
    id: z.uuid(),
    nombreCompleto: z.string(),
    cargo: z.string().nullable(),
    area: z.null(),
    roles: z.array(z.object({ id: z.uuid(), codigo: z.string(), nombre: z.string() })),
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
