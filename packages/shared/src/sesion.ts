import { z } from 'zod';

// `GET /api/v1/sesion` (docs/05-api.md §5.1). La oficina llega con #17, y los roles y permisos
// con #16: hasta entonces van vacíos.
export const respuestaSesionSchema = z.object({
  datos: z.object({
    id: z.uuid(),
    nombreCompleto: z.string(),
    cargo: z.string().nullable(),
    area: z.null(),
    roles: z.array(z.never()),
    permisos: z.array(z.never()),
  }),
});

export type RespuestaSesion = z.infer<typeof respuestaSesionSchema>;
