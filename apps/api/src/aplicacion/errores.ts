/** Errores de aplicación que la presentación traduce al formato de docs/05 §2. */
export type DetalleError = { campo: string; codigo: string; mensaje: string; regla?: string };

export class ErrorDeValidacion extends Error {
  constructor(
    readonly detalles: DetalleError[],
    mensaje = 'Los datos enviados no son válidos.',
  ) {
    super(mensaje);
    this.name = 'ErrorDeValidacion';
  }
}

export class ErrorDeRegla extends Error {
  constructor(
    readonly regla: string,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorDeRegla';
  }
}

export class ErrorNoEncontrado extends Error {
  constructor(mensaje = 'El recurso solicitado no existe.') {
    super(mensaje);
    this.name = 'ErrorNoEncontrado';
  }
}

export class ErrorDuplicado extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorDuplicado';
  }
}

/** La persona tiene permiso para la ruta, pero no para esta operación sobre este recurso. */
export class ErrorSinPermiso extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorSinPermiso';
  }
}

/** El archivo subido no se puede procesar: demasiado grande (413) o no es un PDF (415) (BR-06). */
export class ErrorDeArchivo extends Error {
  constructor(
    readonly motivo: 'DEMASIADO_GRANDE' | 'NO_SOPORTADO',
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorDeArchivo';
  }
}

/** La acción no es válida para el estado actual del documento (409, docs/05 §2.1). */
export class ErrorDeTransicion extends Error {
  constructor(
    readonly regla: string,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorDeTransicion';
  }
}
