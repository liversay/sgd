import type {
  AccionPermiso,
  AlcanceOficina,
  CategoriaDocumento,
  Modulo,
  PermisoEfectivo,
} from '@sgd/shared';

/** Los 7 roles que crea la migración inicial (docs/06 §5). */
export const ROLES_POR_DEFECTO = [
  ['REGISTRADOR', 'Registrador'],
  ['REVISOR', 'Revisor'],
  ['APROBADOR', 'Aprobador (jefe de oficina)'],
  ['CONSULTA', 'Consulta'],
  ['GERENCIA', 'Gerencia'],
  ['ADMIN', 'Administrador'],
  ['AUDITOR', 'Auditor'],
] as const;
export type CodigoRol = (typeof ROLES_POR_DEFECTO)[number][0];

/**
 * T = todos con oficina TODAS; P = todos con oficina PROPIA; ADM / VAL = categoría con TODAS.
 * Transcripción de docs/06 §5.1 a §5.3; si cambia el documento, cambia esta tabla y la migración.
 */
type Celda = 'T' | 'P' | 'ADM' | 'VAL';
type Fila = [Modulo, AccionPermiso, Partial<Record<CodigoRol, Celda>>];

const JEFE_P = { APROBADOR: 'P' } as const;
const SOLO_ADMIN = { ADMIN: 'T' } as const;

const FILAS: Fila[] = [
  ['REGISTRO', 'VER', { REGISTRADOR: 'T', REVISOR: 'T', APROBADOR: 'P', ADMIN: 'T', AUDITOR: 'T' }],
  ['REGISTRO', 'CREAR', { REGISTRADOR: 'T' }],
  ['REGISTRO', 'EDITAR', { REGISTRADOR: 'T', REVISOR: 'T', APROBADOR: 'P' }],
  ['TRAMITACION', 'VER', { REVISOR: 'T', APROBADOR: 'P' }],
  ['TRAMITACION', 'APROBAR', { REVISOR: 'T', APROBADOR: 'P' }],
  ['TRAMITACION', 'RECHAZAR', { REVISOR: 'T', APROBADOR: 'P' }],
  ['TRAMITACION', 'DEVOLVER', { REVISOR: 'T', APROBADOR: 'P' }],
  ['TRAMITACION', 'REENVIAR', { REGISTRADOR: 'T', REVISOR: 'T', APROBADOR: 'P' }],
  ['TRAMITACION', 'REASIGNAR', JEFE_P],
  ['TRAMITACION', 'ARCHIVAR', JEFE_P],
  ['TRAMITACION', 'ANULAR', { REGISTRADOR: 'ADM', APROBADOR: 'P', ADMIN: 'T' }],
  [
    'SEGUIMIENTO',
    'VER',
    {
      REGISTRADOR: 'T',
      REVISOR: 'T',
      APROBADOR: 'P',
      CONSULTA: 'T',
      GERENCIA: 'T',
      ADMIN: 'T',
      AUDITOR: 'T',
    },
  ],
  ['SEGUIMIENTO', 'EXPORTAR', { APROBADOR: 'P', GERENCIA: 'T', AUDITOR: 'T' }],
  [
    'EXPEDIENTES',
    'VER',
    {
      REGISTRADOR: 'T',
      REVISOR: 'T',
      APROBADOR: 'P',
      CONSULTA: 'T',
      GERENCIA: 'T',
      ADMIN: 'T',
      AUDITOR: 'T',
    },
  ],
  ['EXPEDIENTES', 'VER_CONFIDENCIAL', { ADMIN: 'T', AUDITOR: 'T' }],
  ['EXPEDIENTES', 'CREAR', { REGISTRADOR: 'T', REVISOR: 'T', APROBADOR: 'P' }],
  ['EXPEDIENTES', 'EDITAR', { REGISTRADOR: 'T', REVISOR: 'T', APROBADOR: 'P' }],
  ['EXPEDIENTES', 'EXPORTAR', { APROBADOR: 'P', GERENCIA: 'T', AUDITOR: 'T' }],
  ['TIPOS_CAMPOS', 'VER', { ADMIN: 'T', AUDITOR: 'T' }],
  ['TIPOS_CAMPOS', 'CREAR', SOLO_ADMIN],
  ['TIPOS_CAMPOS', 'EDITAR', SOLO_ADMIN],
  ['ADMINISTRACION', 'VER', { ADMIN: 'T', AUDITOR: 'T' }],
  ['ADMINISTRACION', 'CREAR', { REGISTRADOR: 'VAL', ADMIN: 'T' }],
  ['ADMINISTRACION', 'EDITAR', SOLO_ADMIN],
  ['ADMINISTRACION', 'CONFIGURAR', SOLO_ADMIN],
  ['SEGURIDAD', 'VER', { ADMIN: 'T', AUDITOR: 'T' }],
  ['SEGURIDAD', 'CREAR', SOLO_ADMIN],
  ['SEGURIDAD', 'EDITAR', SOLO_ADMIN],
  ['SEGURIDAD', 'CONFIGURAR', SOLO_ADMIN],
  ['AUDITORIA', 'VER', { AUDITOR: 'T' }],
  ['AUDITORIA', 'VERIFICAR', { AUDITOR: 'T' }],
  ['AUDITORIA', 'EXPORTAR', { AUDITOR: 'T' }],
  ['SIG', 'VER', { APROBADOR: 'P', GERENCIA: 'T', AUDITOR: 'T' }],
  ['SIG', 'EXPORTAR', { APROBADOR: 'P', GERENCIA: 'T' }],
];

function permisoDe(modulo: Modulo, accion: AccionPermiso, celda: Celda): PermisoEfectivo {
  const categoria: CategoriaDocumento | null =
    celda === 'ADM' ? 'ADMINISTRATIVO' : celda === 'VAL' ? 'VALOR' : null;
  const alcanceOficina: AlcanceOficina = celda === 'P' ? 'PROPIA' : 'TODAS';
  return { modulo, accion, categoria, tipoDocumentoId: null, alcanceOficina };
}

/** Los permisos por defecto de cada rol. */
export function matrizPorDefecto(): Record<CodigoRol, PermisoEfectivo[]> {
  const matriz = Object.fromEntries(
    ROLES_POR_DEFECTO.map(([codigo]) => [codigo, []]),
  ) as unknown as Record<CodigoRol, PermisoEfectivo[]>;
  for (const [modulo, accion, celdas] of FILAS) {
    for (const [rol, celda] of Object.entries(celdas) as [CodigoRol, Celda][]) {
      matriz[rol].push(permisoDe(modulo, accion, celda));
    }
  }
  return matriz;
}
