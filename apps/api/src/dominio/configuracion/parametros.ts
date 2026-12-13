/** Parámetros configurables y sus rangos (docs/03 BR-90). Las claves son fijas. */
export type DefinicionParametro = {
  clave: string;
  descripcion: string;
  porDefecto: string | number;
  /** Rango entero `[min, max]`; sin rango, el valor es el de `fijo`. */
  rango?: readonly [number, number];
  fijo?: string;
};

export const PARAMETROS: readonly DefinicionParametro[] = [
  {
    clave: 'zona_horaria',
    descripcion: 'Zona horaria de los plazos y del correlativo (fija en el MVP)',
    porDefecto: 'America/Panama',
    fijo: 'America/Panama',
  },
  {
    clave: 'plazo_oficina_dias',
    descripcion: 'Plazo por oficina, en días hábiles',
    porDefecto: 30,
    rango: [1, 365],
  },
  {
    clave: 'semaforo_porcentaje_aviso',
    descripcion: 'Porcentaje del plazo en que el semáforo pasa a «por vencer»',
    porDefecto: 75,
    rango: [1, 99],
  },
  {
    clave: 'pdf_max_mb',
    descripcion: 'Tamaño máximo del PDF, en MB',
    porDefecto: 20,
    rango: [1, 50],
  },
  {
    clave: 'job_plazos_minutos',
    descripcion: 'Intervalo del job de plazos, en minutos',
    porDefecto: 15,
    rango: [1, 1440],
  },
  {
    clave: 'login_max_intentos',
    descripcion: 'Intentos de inicio de sesión antes del bloqueo',
    porDefecto: 5,
    rango: [1, 20],
  },
  {
    clave: 'login_bloqueo_minutos',
    descripcion: 'Minutos de bloqueo de una cuenta',
    porDefecto: 15,
    rango: [1, 1440],
  },
  {
    clave: 'sig_meta_a_tiempo',
    descripcion: 'Meta de cumplimiento a tiempo del SIG, en %',
    porDefecto: 90,
    rango: [1, 100],
  },
];

export const definicionDe = (clave: string) => PARAMETROS.find((p) => p.clave === clave);

export type ResultadoParametro =
  { ok: true; valor: string | number } | { ok: false; mensaje: string };

/** BR-90: el valor debe estar dentro del rango del parámetro; los enteros no admiten decimales. */
export function validarParametro(def: DefinicionParametro, valor: unknown): ResultadoParametro {
  if (def.fijo !== undefined) {
    return valor === def.fijo
      ? { ok: true, valor }
      : { ok: false, mensaje: `${def.clave} es fijo en el MVP: ${def.fijo}.` };
  }
  const [min, max] = def.rango!;
  if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < min || valor > max) {
    return { ok: false, mensaje: `${def.clave} es un entero de ${min} a ${max}.` };
  }
  return { ok: true, valor };
}
