import { z } from 'zod';

// Formato de error de docs/05-api.md §2.
export const respuestaErrorSchema = z.object({
  error: z.object({
    codigo: z.string(),
    mensaje: z.string(),
    regla: z.string().optional(),
    detalles: z
      .array(
        z.object({
          campo: z.string(),
          codigo: z.string(),
          mensaje: z.string(),
          regla: z.string().optional(),
        }),
      )
      .optional(),
    traceId: z.string(),
  }),
});

export type RespuestaError = z.infer<typeof respuestaErrorSchema>;
