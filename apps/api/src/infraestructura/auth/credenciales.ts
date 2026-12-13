import { randomInt } from 'node:crypto';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import type { Credenciales } from '../../aplicacion/usuarios/puertos.js';

// Sin caracteres que se confunden (0/O, 1/l/I): la contraseña temporal se lee y se dicta.
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const LARGO_TEMPORAL = 16;

/** Hash y verificación de Better Auth, para que el inicio de sesión reconozca lo que se guarde. */
export const credencialesBetterAuth: Credenciales = {
  async temporal() {
    const contrasena = Array.from(
      { length: LARGO_TEMPORAL },
      () => ALFABETO[randomInt(ALFABETO.length)],
    ).join('');
    return { contrasena, hash: await hashPassword(contrasena) };
  },
  hashear: (contrasena) => hashPassword(contrasena),
  verificar: (hash, contrasena) => verifyPassword({ hash, password: contrasena }),
};
