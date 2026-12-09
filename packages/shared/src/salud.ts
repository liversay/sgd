import { z } from 'zod';

export const respuestaSaludSchema = z.object({
  datos: z.object({
    estado: z.literal('ok'),
    baseDatos: z.literal('ok'),
  }),
});

export type RespuestaSalud = z.infer<typeof respuestaSaludSchema>;
