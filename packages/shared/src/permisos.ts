import { z } from 'zod';

// Catálogo de permisos (docs/06-seguridad-rbac.md §3.1, docs/04 §3.4).
export const MODULOS = [
  'REGISTRO',
  'TRAMITACION',
  'SEGUIMIENTO',
  'EXPEDIENTES',
  'TIPOS_CAMPOS',
  'ADMINISTRACION',
  'SEGURIDAD',
  'AUDITORIA',
  'SIG',
] as const;
export const ACCIONES = [
  'VER',
  'VER_CONFIDENCIAL',
  'CREAR',
  'EDITAR',
  'APROBAR',
  'RECHAZAR',
  'DEVOLVER',
  'REENVIAR',
  'REASIGNAR',
  'ARCHIVAR',
  'ANULAR',
  'EXPORTAR',
  'VERIFICAR',
  'CONFIGURAR',
] as const;
export const CATEGORIAS = ['ADMINISTRATIVO', 'VALOR'] as const;
export const ALCANCES_OFICINA = ['TODAS', 'PROPIA'] as const;

export type Modulo = (typeof MODULOS)[number];
export type AccionPermiso = (typeof ACCIONES)[number];
export type CategoriaDocumento = (typeof CATEGORIAS)[number];
export type AlcanceOficina = (typeof ALCANCES_OFICINA)[number];
/** Cómo se acota un permiso: a todo, a una categoría o a un tipo concreto. */
export type ClaseAlcance = 'todos' | 'categoria' | 'tipo';

export const moduloSchema = z.enum(MODULOS);
export const accionSchema = z.enum(ACCIONES);
export const categoriaSchema = z.enum(CATEGORIAS);
export const alcanceOficinaSchema = z.enum(ALCANCES_OFICINA);

/** Un permiso tal como lo ve la API: el alcance es una categoría, un tipo o ninguno (todos). */
export type PermisoEfectivo = {
  modulo: Modulo;
  accion: AccionPermiso;
  categoria: CategoriaDocumento | null;
  tipoDocumentoId: string | null;
  alcanceOficina: AlcanceOficina;
};

export const permisoEntradaSchema = z.object({
  modulo: moduloSchema,
  accion: accionSchema,
  categoria: categoriaSchema.nullish(),
  tipoDocumentoId: z.uuid().nullish(),
  alcanceOficina: alcanceOficinaSchema,
});
export type PermisoEntrada = z.infer<typeof permisoEntradaSchema>;

export type CombinacionValida = {
  modulo: Modulo;
  acciones: readonly AccionPermiso[];
  alcances: readonly ClaseAlcance[];
  alcancesOficina: readonly AlcanceOficina[];
  /** Si el alcance es una categoría, solo estas (por defecto, las dos). */
  categorias?: readonly CategoriaDocumento[];
};

const TODAS_Y_PROPIA = ['TODAS', 'PROPIA'] as const;
const SOLO_TODAS = ['TODAS'] as const;
const CUALQUIERA = ['todos', 'categoria', 'tipo'] as const;

/** docs/06 §3.1, «Combinaciones válidas». */
export const COMBINACIONES_VALIDAS: readonly CombinacionValida[] = [
  {
    modulo: 'REGISTRO',
    acciones: ['VER', 'CREAR', 'EDITAR'],
    alcances: CUALQUIERA,
    alcancesOficina: TODAS_Y_PROPIA,
  },
  {
    modulo: 'TRAMITACION',
    acciones: [
      'VER',
      'APROBAR',
      'RECHAZAR',
      'DEVOLVER',
      'REENVIAR',
      'REASIGNAR',
      'ARCHIVAR',
      'ANULAR',
    ],
    alcances: CUALQUIERA,
    alcancesOficina: TODAS_Y_PROPIA,
  },
  {
    modulo: 'SEGUIMIENTO',
    acciones: ['VER', 'EXPORTAR'],
    alcances: CUALQUIERA,
    alcancesOficina: TODAS_Y_PROPIA,
  },
  {
    modulo: 'EXPEDIENTES',
    acciones: ['VER', 'CREAR', 'EDITAR', 'EXPORTAR'],
    alcances: ['todos'],
    alcancesOficina: TODAS_Y_PROPIA,
  },
  {
    modulo: 'EXPEDIENTES',
    acciones: ['VER_CONFIDENCIAL'],
    alcances: CUALQUIERA,
    alcancesOficina: TODAS_Y_PROPIA,
  },
  {
    modulo: 'TIPOS_CAMPOS',
    acciones: ['VER', 'CREAR', 'EDITAR'],
    alcances: CUALQUIERA,
    alcancesOficina: SOLO_TODAS,
  },
  {
    modulo: 'ADMINISTRACION',
    acciones: ['VER', 'CONFIGURAR'],
    alcances: CUALQUIERA,
    alcancesOficina: SOLO_TODAS,
  },
  {
    modulo: 'ADMINISTRACION',
    acciones: ['CREAR'],
    alcances: ['todos', 'categoria'],
    alcancesOficina: SOLO_TODAS,
    categorias: ['VALOR'],
  },
  {
    modulo: 'ADMINISTRACION',
    acciones: ['EDITAR'],
    alcances: ['todos'],
    alcancesOficina: SOLO_TODAS,
  },
  {
    modulo: 'SEGURIDAD',
    acciones: ['VER', 'CREAR', 'EDITAR', 'CONFIGURAR'],
    alcances: ['todos'],
    alcancesOficina: SOLO_TODAS,
  },
  {
    modulo: 'AUDITORIA',
    acciones: ['VER', 'VERIFICAR', 'EXPORTAR'],
    alcances: ['todos'],
    alcancesOficina: SOLO_TODAS,
  },
  {
    modulo: 'SIG',
    acciones: ['VER', 'EXPORTAR'],
    alcances: CUALQUIERA,
    alcancesOficina: TODAS_Y_PROPIA,
  },
];

export function claseDeAlcance(p: {
  categoria?: CategoriaDocumento | null;
  tipoDocumentoId?: string | null;
}): ClaseAlcance | 'ambos' {
  if (p.categoria && p.tipoDocumentoId) return 'ambos';
  if (p.tipoDocumentoId) return 'tipo';
  return p.categoria ? 'categoria' : 'todos';
}

export type ResultadoValidacion = { ok: true } | { ok: false; mensaje: string };

/** BR-60: alcance único y combinación módulo · acción · alcance · oficina admitida. */
export function validarPermiso(p: PermisoEntrada): ResultadoValidacion {
  const clase = claseDeAlcance(p);
  if (clase === 'ambos') {
    return { ok: false, mensaje: 'El alcance es una categoría, un tipo o todos' };
  }
  const combinacion = COMBINACIONES_VALIDAS.find(
    (c) => c.modulo === p.modulo && c.acciones.includes(p.accion),
  );
  if (!combinacion) {
    return { ok: false, mensaje: `${p.modulo} · ${p.accion} no es una combinación válida` };
  }
  if (!combinacion.alcances.includes(clase)) {
    return { ok: false, mensaje: `${p.modulo} · ${p.accion} no admite alcance ${clase}` };
  }
  if (
    clase === 'categoria' &&
    combinacion.categorias &&
    !combinacion.categorias.includes(p.categoria!)
  ) {
    return {
      ok: false,
      mensaje: `${p.modulo} · ${p.accion} solo admite la categoría ${combinacion.categorias.join(', ')}`,
    };
  }
  if (!combinacion.alcancesOficina.includes(p.alcanceOficina)) {
    return {
      ok: false,
      mensaje: `${p.modulo} · ${p.accion} no admite alcance de oficina ${p.alcanceOficina}`,
    };
  }
  return { ok: true };
}
