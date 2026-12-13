import { describe, expect, it } from 'vitest';
import { PARAMETROS, definicionDe, validarParametro } from './parametros.js';

const prueba = (clave: string, valor: unknown) => validarParametro(definicionDe(clave)!, valor).ok;

describe('parámetros (BR-90)', () => {
  it('CA-CFG-04: define los ocho parámetros con sus valores por defecto', () => {
    expect(Object.fromEntries(PARAMETROS.map((p) => [p.clave, p.porDefecto]))).toEqual({
      zona_horaria: 'America/Panama',
      plazo_oficina_dias: 30,
      semaforo_porcentaje_aviso: 75,
      pdf_max_mb: 20,
      job_plazos_minutos: 15,
      login_max_intentos: 5,
      login_bloqueo_minutos: 15,
      sig_meta_a_tiempo: 90,
    });
  });

  it.each([
    ['zona_horaria', 'UTC', false],
    ['zona_horaria', 'America/Panama', true],
    ['plazo_oficina_dias', 0, false],
    ['plazo_oficina_dias', 1, true],
    ['plazo_oficina_dias', 365, true],
    ['plazo_oficina_dias', 366, false],
    ['semaforo_porcentaje_aviso', 0, false],
    ['semaforo_porcentaje_aviso', 99, true],
    ['semaforo_porcentaje_aviso', 100, false],
    ['pdf_max_mb', 50, true],
    ['pdf_max_mb', 51, false],
    ['job_plazos_minutos', 1441, false],
    ['login_max_intentos', 21, false],
    ['login_bloqueo_minutos', 0, false],
    ['sig_meta_a_tiempo', 100, true],
    ['sig_meta_a_tiempo', 101, false],
    ['plazo_oficina_dias', 2.5, false],
    ['plazo_oficina_dias', '30', false],
  ])('CA-CFG-05: %s = %s → %s', (clave, valor, esperado) => {
    expect(prueba(clave, valor)).toBe(esperado);
  });

  it('CA-CFG-05: una clave desconocida no tiene definición', () => {
    expect(definicionDe('otra')).toBeUndefined();
  });
});
