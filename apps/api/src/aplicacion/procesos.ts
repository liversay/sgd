import type { Reloj } from './autenticacion/puertos.js';

/**
 * Procesos automáticos de la API (docs/13 fase 4): el job de plazos (docs/07 §8.4) y el sello
 * diario de la bitácora (BR-75). El monitor recuerda cómo les fue en este proceso de Node y deja
 * en el log una línea JSON por ejecución que falla o que hace algo, con su `ejecucionId`.
 */
export type NombreProceso = 'plazos' | 'sello';

/**
 * `SIN_EJECUTAR`: todavía no terminó ninguna ejecución desde que arrancó la API.
 * `FALLANDO`: la última ejecución terminada falló.
 * `ATRASADO`: la última que salió bien es más vieja que dos intervalos.
 */
export type SituacionProceso = 'OK' | 'SIN_EJECUTAR' | 'FALLANDO' | 'ATRASADO';

export type EstadoProceso = {
  nombre: NombreProceso;
  situacion: SituacionProceso;
  intervaloMs: number;
  ultimoInicio: Date | null;
  ultimoExito: Date | null;
  ultimoFallo: Date | null;
  /** Mensaje del último fallo, sin la pila: lo puede leer quien tiene `AUDITORIA · VER`. */
  ultimoError: string | null;
  ultimaDuracionMs: number | null;
  ejecuciones: number;
  fallos: number;
};

/** Línea del log de la aplicación: el monitor solo necesita escribirla. */
export type EscribirRegistro = (
  nivel: 'info' | 'error',
  mensaje: string,
  campos: Record<string, unknown>,
) => void;

type Registro = Omit<EstadoProceso, 'situacion'>;

export function crearMonitorProcesos(deps: {
  reloj: Reloj;
  nuevoId: () => string;
  escribir: EscribirRegistro;
}) {
  const procesos = new Map<NombreProceso, Registro>();

  /** Da de alta un proceso; `intervaloMs` es cada cuánto debe correr. */
  function registrar(nombre: NombreProceso, intervaloMs: number) {
    const anterior = procesos.get(nombre);
    procesos.set(nombre, {
      ...(anterior ?? {
        nombre,
        ultimoInicio: null,
        ultimoExito: null,
        ultimoFallo: null,
        ultimoError: null,
        ultimaDuracionMs: null,
        ejecuciones: 0,
        fallos: 0,
      }),
      intervaloMs,
    });
  }

  /**
   * Ejecuta `tarea` y anota el resultado. Nunca lanza: un fallo queda en el estado y en el log.
   * `resumen` dice qué dejar en el log si salió bien; si devuelve `null`, no se escribe nada
   * (el sello mira cada minuto y casi siempre no hace nada).
   */
  async function ejecutar<T>(
    nombre: NombreProceso,
    tarea: () => Promise<T>,
    resumen: (resultado: T) => Record<string, unknown> | null = () => ({}),
  ): Promise<T | undefined> {
    const p = procesos.get(nombre);
    if (!p) throw new Error(`Proceso no registrado: ${nombre}`);
    const ejecucionId = deps.nuevoId();
    const inicio = deps.reloj.ahora();
    p.ultimoInicio = inicio;
    try {
      const resultado = await tarea();
      const fin = deps.reloj.ahora();
      p.ultimoExito = fin;
      p.ultimaDuracionMs = fin.getTime() - inicio.getTime();
      p.ejecuciones += 1;
      const campos = resumen(resultado);
      if (campos) {
        deps.escribir('info', `Proceso ${nombre} terminado`, {
          proceso: nombre,
          ejecucionId,
          duracionMs: p.ultimaDuracionMs,
          ...campos,
        });
      }
      return resultado;
    } catch (error) {
      const fin = deps.reloj.ahora();
      p.ultimoFallo = fin;
      p.ultimoError = error instanceof Error ? error.message : String(error);
      p.ultimaDuracionMs = fin.getTime() - inicio.getTime();
      p.ejecuciones += 1;
      p.fallos += 1;
      deps.escribir('error', `Proceso ${nombre} falló`, {
        proceso: nombre,
        ejecucionId,
        duracionMs: p.ultimaDuracionMs,
        error,
      });
      return undefined;
    }
  }

  function situacion(p: Registro, ahora: Date): SituacionProceso {
    if (!p.ultimoExito && !p.ultimoFallo) return 'SIN_EJECUTAR';
    if (p.ultimoFallo && (!p.ultimoExito || p.ultimoFallo >= p.ultimoExito)) return 'FALLANDO';
    if (p.ultimoExito && ahora.getTime() - p.ultimoExito.getTime() > 2 * p.intervaloMs) {
      return 'ATRASADO';
    }
    return 'OK';
  }

  function estado(): EstadoProceso[] {
    const ahora = deps.reloj.ahora();
    return [...procesos.values()].map((p) => ({ ...p, situacion: situacion(p, ahora) }));
  }

  return { registrar, ejecutar, estado };
}
export type MonitorProcesos = ReturnType<typeof crearMonitorProcesos>;
