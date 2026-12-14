import type { Seccion } from '@/components/marco';

export type DefSeccion = Seccion & { descripcion: string };

/** Las secciones del sistema, en el orden del trabajo diario. Cuáles se ven lo decide `usePermiso`. */
export const SECCIONES: DefSeccion[] = [
  {
    id: 'bandeja',
    etiqueta: 'Bandeja',
    descripcion: 'Documentos que esperan su acción: aprobar, rechazar, devolver o asignar.',
  },
  {
    id: 'registro',
    etiqueta: 'Registro',
    descripcion: 'Dar de alta un documento administrativo o de valor, con o sin PDF.',
  },
  {
    id: 'consulta',
    etiqueta: 'Consulta',
    descripcion: 'Buscar documentos, ver dónde están y cuánto plazo les queda.',
  },
  {
    id: 'expedientes',
    etiqueta: 'Expedientes',
    descripcion: 'Agrupar documentos relacionados bajo un mismo expediente.',
  },
  {
    id: 'indicadores',
    etiqueta: 'Indicadores',
    descripcion: 'Volumen, tiempos y cumplimiento de plazos de la gestión.',
  },
  {
    id: 'auditoria',
    etiqueta: 'Auditoría',
    descripcion: 'Bitácora de eventos, sellos diarios y verificación de integridad.',
  },
  {
    id: 'administracion',
    etiqueta: 'Administración',
    descripcion: 'Oficinas, usuarios, terceros, feriados, motivos y parámetros.',
  },
  {
    id: 'tipos',
    etiqueta: 'Tipos y campos',
    descripcion: 'Tipos de documento, subtipos, campos, reglas y flujos.',
  },
  {
    id: 'seguridad',
    etiqueta: 'Seguridad',
    descripcion: 'Roles, permisos y asignación de roles a usuarios.',
  },
];
