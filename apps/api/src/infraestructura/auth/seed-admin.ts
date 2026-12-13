// Seed del primer administrador (docs/06-seguridad-rbac.md §2.3). El alta pública está cerrada, así
// que escribe `user`, `account` y `usuario` directamente, con el hash de contraseñas de Better Auth.
// Corre con la credencial del dueño de la base (§8.7). El alta queda en la bitácora (BR-63).
import { hashPassword } from 'better-auth/crypto';
import { z } from 'zod';
import { normalizarEmail } from '../../aplicacion/autenticacion/inicio-sesion.js';
import type { Bitacora, UnidadDeTrabajo } from '../../aplicacion/bitacora/puertos.js';
import { account, user, usuario } from '../db/esquema.js';
import { ejecutorDe } from '../db/unidad-de-trabajo.js';
import { uuidV7 } from '../id/uuid-v7.js';

export type DatosAdministrador = { email: string; nombre: string; password: string };

// Cada mensaje nombra la variable y nunca su valor. El correo se valida como en el inicio de sesión
// y la contraseña, con la política de `crear-auth.ts`.
const esquema = z.object({
  email: z.string().transform(normalizarEmail).pipe(z.email('ADMIN_EMAIL no es un correo válido')),
  nombre: z.string().trim().min(1, 'ADMIN_NOMBRE está vacío'),
  password: z
    .string()
    .min(12, 'ADMIN_PASSWORD debe tener 12 caracteres o más')
    .max(128, 'ADMIN_PASSWORD debe tener 128 caracteres como máximo'),
});

/** Crea el administrador, activo y sin oficina; si ya hay un usuario con ese correo, no hace nada. */
export async function sembrarAdministrador(
  { unidadDeTrabajo, bitacora }: { unidadDeTrabajo: UnidadDeTrabajo; bitacora: Bitacora },
  datos: DatosAdministrador,
): Promise<'creado' | 'ya-existe'> {
  const validado = esquema.safeParse(datos);
  if (!validado.success) {
    throw new Error(validado.error.issues.map((problema) => problema.message).join('; '));
  }
  const { email, nombre, password } = validado.data;
  const hash = await hashPassword(password);
  const id = uuidV7();

  // Una sola transacción: no puede quedar un `user` sin su credencial o sin su perfil, ni un alta
  // sin su evento.
  return unidadDeTrabajo.ejecutar(async (transaccion) => {
    const tx = ejecutorDe(transaccion);
    // El correo es único: también decide cuál de dos ejecuciones simultáneas lo crea.
    const creados = await tx
      .insert(user)
      .values({ id, name: nombre, email })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id });
    if (!creados.length) return 'ya-existe';

    await tx.insert(account).values({
      id: uuidV7(),
      userId: id,
      providerId: 'credential',
      accountId: id,
      password: hash,
    });
    const [perfil] = await tx.insert(usuario).values({ id, nombreCompleto: nombre }).returning({
      nombre_completo: usuario.nombreCompleto,
      cargo: usuario.cargo,
      area_id: usuario.areaId,
      activo: usuario.activo,
    });
    // Al final: el candado de la bitácora dura hasta el COMMIT. Actor sistema y sin petición.
    await bitacora.registrar(
      transaccion,
      {
        usuarioId: null,
        accion: 'usuario.crear',
        entidad: 'usuario',
        entidadId: id,
        despues: perfil!,
      },
      { ip: null, userAgent: null, requestId: null },
    );
    return 'creado';
  });
}
