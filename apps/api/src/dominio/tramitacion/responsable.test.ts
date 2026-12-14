import { describe, expect, it } from 'vitest';
import { leCorrespondeLaEtapa, tieneACargoElDevuelto } from './responsable.js';

const etapa = { areaId: 'LEG', rolId: 'REVISOR' };
const ana = { usuarioId: 'ana', areaId: 'LEG', rolesIds: ['REVISOR'] };
const luis = { usuarioId: 'luis', areaId: 'LEG', rolesIds: ['OTRO'] };
const rosa = { usuarioId: 'rosa', areaId: 'COM', rolesIds: ['REVISOR'] };

describe('a quién le toca el documento (BR-35, BR-36, BR-41, BR-52)', () => {
  it('TEC: sin responsable, le toca a quien está en la oficina con el rol de la etapa', () => {
    expect(leCorrespondeLaEtapa(null, etapa, ana)).toBe(true);
    expect(leCorrespondeLaEtapa(null, etapa, luis)).toBe(false);
    expect(leCorrespondeLaEtapa(null, etapa, rosa)).toBe(false);
  });

  it('TEC: con responsable asignado, solo a esa persona', () => {
    expect(leCorrespondeLaEtapa('luis', etapa, luis)).toBe(true);
    expect(leCorrespondeLaEtapa('luis', etapa, ana)).toBe(false);
  });

  it('TEC: el devuelto a una etapa lo tiene quien atiende la etapa', () => {
    const doc = { responsableUsuarioId: null, areaOrigenId: 'COM' };
    expect(tieneACargoElDevuelto(doc, etapa, ana, false)).toBe(true);
    expect(tieneACargoElDevuelto(doc, etapa, rosa, true)).toBe(false);
  });

  it('TEC: el devuelto a la oficina de origen lo tiene quien puede editar en esa oficina', () => {
    const doc = { responsableUsuarioId: null, areaOrigenId: 'COM' };
    expect(tieneACargoElDevuelto(doc, null, rosa, true)).toBe(true);
    expect(tieneACargoElDevuelto(doc, null, rosa, false)).toBe(false);
    expect(tieneACargoElDevuelto(doc, null, ana, true)).toBe(false);
  });

  it('TEC: el devuelto con responsable lo tiene solo el responsable', () => {
    const doc = { responsableUsuarioId: 'rosa', areaOrigenId: 'COM' };
    expect(tieneACargoElDevuelto(doc, null, rosa, false)).toBe(true);
    expect(tieneACargoElDevuelto(doc, etapa, ana, true)).toBe(false);
  });
});
