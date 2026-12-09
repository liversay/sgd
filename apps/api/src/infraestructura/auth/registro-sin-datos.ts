// Los errores de Drizzle llevan la consulta y sus parámetros («Failed query: <sql>\nparams: <valores>»),
// que pueden ser un correo o un token de sesión. Al registrarlos se conservan la consulta y la causa,
// no los valores (docs/06 §8.6: nunca registrar contraseñas, tokens ni cookies).

/** Quita la lista de parámetros de un mensaje de error de Drizzle. */
export function sinParametros(texto: string): string {
  return texto.replace(/params:[\s\S]*/i, 'params: [omitidos]');
}

/** Texto apto para el log: errores sin parámetros (con la causa), texto limpio y nada más. */
export function describirSinDatos(valor: unknown): string {
  if (valor instanceof Error) {
    const causa =
      valor.cause instanceof Error ? ` (causa: ${sinParametros(valor.cause.message)})` : '';
    return `${valor.name}: ${sinParametros(valor.message)}${causa}`;
  }
  return typeof valor === 'string' ? sinParametros(valor) : '[omitido]';
}
