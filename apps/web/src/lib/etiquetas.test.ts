import { describe, expect, it } from 'vitest';
import { EVENTOS_AUTOMATICOS, eventoEs, permisoEs } from './etiquetas';

describe('etiquetas en español', () => {
  it('nombra el permiso con módulo y acción legibles', () => {
    expect(permisoEs('TIPOS_CAMPOS', 'VER_CONFIDENCIAL')).toBe(
      'Tipos y campos · Ver confidenciales',
    );
  });

  it('un código desconocido se muestra tal cual, nunca vacío', () => {
    expect(eventoEs('sesion.iniciar')).toBe('Inició sesión');
    expect(eventoEs('algo.nuevo')).toBe('algo.nuevo');
    expect(permisoEs('NUEVO', 'RARO')).toBe('NUEVO · RARO');
  });

  it('los eventos automáticos tienen nombre propio', () => {
    for (const codigo of EVENTOS_AUTOMATICOS) expect(eventoEs(codigo)).not.toBe(codigo);
  });
});
