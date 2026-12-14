/** Nombres en español de los códigos técnicos que la API entrega (módulos, acciones y eventos). */

const MODULOS: Record<string, string> = {
  REGISTRO: 'Registro',
  TRAMITACION: 'Tramitación',
  SEGUIMIENTO: 'Consulta y seguimiento',
  EXPEDIENTES: 'Expedientes',
  TIPOS_CAMPOS: 'Tipos y campos',
  ADMINISTRACION: 'Administración',
  SEGURIDAD: 'Seguridad',
  AUDITORIA: 'Auditoría',
  SIG: 'Indicadores',
};

const ACCIONES_PERMISO: Record<string, string> = {
  VER: 'Ver',
  VER_CONFIDENCIAL: 'Ver confidenciales',
  CREAR: 'Crear',
  EDITAR: 'Editar',
  APROBAR: 'Aprobar',
  RECHAZAR: 'Rechazar',
  DEVOLVER: 'Devolver',
  REENVIAR: 'Reenviar',
  REASIGNAR: 'Reasignar',
  ARCHIVAR: 'Archivar',
  ANULAR: 'Anular',
  EXPORTAR: 'Exportar',
  VERIFICAR: 'Verificar',
  CONFIGURAR: 'Configurar',
};

export const moduloEs = (codigo: string) => MODULOS[codigo] ?? codigo;
export const accionPermisoEs = (codigo: string) => ACCIONES_PERMISO[codigo] ?? codigo;

/** `Registro · Ver`: el permiso tal como lo lee una persona. */
export const permisoEs = (modulo: string, accion: string) =>
  `${moduloEs(modulo)} · ${accionPermisoEs(accion)}`;

/** Eventos de la bitácora: el código sigue siendo el que se filtra y se exporta. */
export const EVENTOS_BITACORA: Record<string, string> = {
  'sesion.iniciar': 'Inició sesión',
  'sesion.cerrar': 'Cerró sesión',
  'documento.registrar': 'Registró un documento',
  'documento.editar': 'Editó un documento',
  'documento.aprobar': 'Aprobó un documento',
  'documento.liberar': 'Liberó un documento',
  'documento.exportar': 'Exportó documentos',
  'documento.devolver': 'Devolvió un documento',
  'documento.rechazar': 'Rechazó un documento',
  'documento.anular': 'Anuló un documento',
  'documento.archivar': 'Archivó un documento',
  'documento.reenviar': 'Reenvió un documento',
  'documento.reasignar': 'Reasignó un documento',
  'documento.pdf': 'Generó el PDF de un documento',
  'memo.pdf': 'Generó el PDF de un memorando',
  'documento.semaforo': 'Cambió el semáforo de un plazo',
  'documento.recalcular_vencimiento': 'Recalculó el vencimiento de un documento',
  'documento_expediente.vincular': 'Vinculó un documento a un expediente',
  'expediente.crear': 'Creó un expediente',
  'expediente.editar': 'Editó un expediente',
  'expediente.activar': 'Activó un expediente',
  'expediente.desactivar': 'Desactivó un expediente',
  'expediente.exportar': 'Exportó un expediente',
  'area.crear': 'Creó una oficina',
  'area.editar': 'Editó una oficina',
  'area.activar': 'Activó una oficina',
  'area.desactivar': 'Desactivó una oficina',
  'campo.crear': 'Creó un campo',
  'campo.editar': 'Editó un campo',
  'campo.activar': 'Activó un campo',
  'campo.desactivar': 'Desactivó un campo',
  'campo.reordenar': 'Reordenó los campos',
  'feriado.crear': 'Creó un feriado',
  'feriado.editar': 'Editó un feriado',
  'feriado.activar': 'Activó un feriado',
  'feriado.desactivar': 'Desactivó un feriado',
  'feriado.recalcular_vencimientos': 'Recalculó vencimientos por un feriado',
  'flujo.configurar': 'Configuró un flujo',
  'motivo.crear': 'Creó un motivo',
  'motivo.desactivar': 'Desactivó un motivo',
  'parametro.editar': 'Editó un parámetro',
  'parametro.recalcular_vencimientos': 'Recalculó vencimientos por un parámetro',
  'permiso.editar': 'Editó los permisos de un rol',
  'permiso.otorgar': 'Otorgó un permiso',
  'permiso.revocar': 'Revocó un permiso',
  'rol.crear': 'Creó un rol',
  'rol.editar': 'Editó un rol',
  'rol.activar': 'Activó un rol',
  'rol.desactivar': 'Desactivó un rol',
  'sig.exportar': 'Exportó indicadores',
  'subtipo.crear': 'Creó un subtipo',
  'subtipo.editar': 'Editó un subtipo',
  'subtipo.desactivar': 'Desactivó un subtipo',
  'tercero.crear': 'Creó un tercero',
  'tercero.editar': 'Editó un tercero',
  'tercero.desactivar': 'Desactivó un tercero',
  'tipo.crear': 'Creó un tipo de documento',
  'tipo.editar': 'Editó un tipo de documento',
  'tipo.desactivar': 'Desactivó un tipo de documento',
  'usuario.crear': 'Creó un usuario',
  'usuario.editar': 'Editó un usuario',
  'usuario.activar': 'Activó un usuario',
  'usuario.desactivar': 'Desactivó un usuario',
  'usuario.bloquear': 'Bloqueó a un usuario',
  'usuario.desbloquear': 'Desbloqueó a un usuario',
  'usuario.cambiar_contrasena': 'Cambió su contraseña',
  'usuario.restablecer_contrasena': 'Restableció la contraseña de un usuario',
  'usuario_rol.asignar': 'Asignó roles a un usuario',
  'bitacora.exportar': 'Exportó la bitácora',
  'bitacora.verificar': 'Verificó la integridad de la bitácora',
};

/** Eventos que el sistema genera solo, sin que una persona haga algo. */
export const EVENTOS_AUTOMATICOS = ['documento.semaforo', 'documento.recalcular_vencimiento'];

export const eventoEs = (codigo: string) => EVENTOS_BITACORA[codigo] ?? codigo;
