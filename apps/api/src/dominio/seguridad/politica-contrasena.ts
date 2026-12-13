/** Política de contraseñas (docs/06 §2.4): longitud, lista de comunes y no contener datos personales. */
export const LARGO_MINIMO = 12;
export const LARGO_MAXIMO = 128;
const FRAGMENTO_MINIMO = 4;

// Contraseñas comunes de 12 o más caracteres; se comparan sin mayúsculas ni separadores.
const COMUNES = new Set([
  '123456789012',
  '1234567890123',
  'password1234',
  'password12345',
  'passwordpassword',
  'contrasena123',
  'contrasena1234',
  'qwertyuiop12',
  'qwertyuiopas',
  'qwertyuiopasdf',
  'abcdefghijkl',
  'abcdefghijklmnop',
  'iloveyou1234',
  'administrador',
  'administrator',
  'welcome12345',
  'letmein12345',
  'changeme1234',
  'cambiame1234',
  '111111111111',
  '000000000000',
  'aaaaaaaaaaaa',
  'sistema123456',
  'bienvenido123',
]);

const limpiar = (texto: string) =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');

/** `null` si la contraseña sirve; si no, el motivo para la persona. */
export function motivoDeRechazo(
  password: string,
  datos: { email: string; nombreCompleto: string },
): string | null {
  if (password.length < LARGO_MINIMO) return `Debe tener al menos ${LARGO_MINIMO} caracteres.`;
  if (password.length > LARGO_MAXIMO) return `Debe tener ${LARGO_MAXIMO} caracteres como máximo.`;
  const limpia = limpiar(password);
  if (COMUNES.has(limpia) || /^(.)\1+$/.test(limpia)) return 'Es una contraseña demasiado común.';
  const personales = [datos.email.split('@')[0] ?? '', ...datos.nombreCompleto.split(/\s+/)].map(
    limpiar,
  );
  if (personales.some((p) => p.length >= FRAGMENTO_MINIMO && limpia.includes(p))) {
    return 'No debe contener su correo ni su nombre.';
  }
  return null;
}
