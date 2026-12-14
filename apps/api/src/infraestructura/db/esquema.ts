// Esquema de Drizzle (docs/04-modelo-de-datos.md).
//
// Las tablas `user`, `session`, `account`, `verification` y `rate_limit` salen de la CLI de Better Auth
// y se ajustaron a docs/04: ids `uuid` (UUID v7, los genera `uuidV7`), fechas `timestamptz` y nombres
// en snake_case. Es un ajuste de tipos, no de estructura. Para regenerarlas tras actualizar Better Auth:
//   pnpm dlx auth@<versión> generate --config apps/api/src/infraestructura/auth/config-cli.ts \
//     --output <archivo temporal>
// y volver a aplicar los mismos ajustes sobre el resultado.
import { relations, sql } from 'drizzle-orm';
import {
  bigint,
  type AnyPgColumn,
  bigserial,
  boolean,
  date,
  char,
  index,
  inet,
  numeric,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import {
  ACCIONES,
  ACCIONES_TRAMITE,
  ALCANCES_OFICINA,
  CATEGORIAS,
  CLASES_VALOR,
  ESTADOS_DOCUMENTO,
  SEMAFOROS,
  MODULOS,
  RELACIONES_EXPEDIENTE,
  TIPOS_DATO_CAMPO,
  TIPOS_MOTIVO,
  TIPOS_NOTIFICACION,
} from '@sgd/shared';
import { check } from 'drizzle-orm/pg-core';
import type { Json } from '../../dominio/bitacora/evento.js';

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true });

export const user = pgTable('user', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  createdAt: fecha('created_at').defaultNow().notNull(),
  updatedAt: fecha('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const session = pgTable(
  'session',
  {
    id: uuid('id').primaryKey(),
    expiresAt: fecha('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: fecha('created_at').defaultNow().notNull(),
    updatedAt: fecha('updated_at')
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (tabla) => [index('session_user_id_idx').on(tabla.userId)],
);

export const account = pgTable(
  'account',
  {
    id: uuid('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: fecha('access_token_expires_at'),
    refreshTokenExpiresAt: fecha('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: fecha('created_at').defaultNow().notNull(),
    updatedAt: fecha('updated_at')
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [index('account_user_id_idx').on(tabla.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: uuid('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: fecha('expires_at').notNull(),
    createdAt: fecha('created_at').defaultNow().notNull(),
    updatedAt: fecha('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (tabla) => [index('verification_identifier_idx').on(tabla.identifier)],
);

export const rateLimit = pgTable('rate_limit', {
  id: uuid('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}));

/**
 * Perfil de negocio (docs/04 §3.4), 1 a 1 con `user`: `usuario.id` es `user.id`.
 * `area_id` es la oficina del usuario (nula hasta que se le asigne una).
 */
export const usuario = pgTable('usuario', {
  id: uuid('id')
    .primaryKey()
    .references(() => user.id),
  areaId: uuid('area_id').references((): AnyPgColumn => area.id),
  nombreCompleto: text('nombre_completo').notNull(),
  cargo: text('cargo'),
  activo: boolean('activo').default(true).notNull(),
  /** La contraseña temporal del alta o del restablecimiento obliga a cambiarla (docs/06 §2.4). */
  debeCambiarContrasena: boolean('debe_cambiar_contrasena').default(false).notNull(),
  intentosFallidos: smallint('intentos_fallidos').default(0).notNull(),
  bloqueadoHasta: fecha('bloqueado_hasta'),
  creadoEn: fecha('creado_en').defaultNow().notNull(),
  creadoPor: uuid('creado_por'),
  actualizadoEn: fecha('actualizado_en')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  actualizadoPor: uuid('actualizado_por'),
});

/**
 * Las columnas de `bitacora` sin el `id`. El repositorio inserta con ellas: `sgd_app` no tiene
 * `INSERT` sobre `id`, y Drizzle escribe en la consulta todas las columnas de la tabla que recibe.
 */
export function columnasDeEvento() {
  return {
    ocurridoEn: fecha('ocurrido_en').notNull(),
    usuarioId: uuid('usuario_id'),
    accion: varchar('accion', { length: 50 }).notNull(),
    entidad: varchar('entidad', { length: 50 }).notNull(),
    entidadId: varchar('entidad_id', { length: 64 }).notNull(),
    documentoId: uuid('documento_id'),
    antes: jsonb('antes').$type<Json>(),
    despues: jsonb('despues').$type<Json>(),
    ip: inet('ip'),
    userAgent: varchar('user_agent', { length: 255 }),
    // Único: dos eventos con el mismo anterior serían una bifurcación de la cadena.
    hashAnterior: char('hash_anterior', { length: 64 }).notNull().unique(),
    hash: char('hash', { length: 64 }).notNull(),
  };
}

/**
 * Bitácora de solo inserción (docs/04 §3.5, BR-70 a BR-72). Sin claves foráneas: el evento
 * sobrevive a todo. Los privilegios de `sgd_app` y los triggers que impiden modificarla están en
 * la migración `0002_bitacora`.
 */
export const bitacora = pgTable('bitacora', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  ...columnasDeEvento(),
});

export const moduloEnum = pgEnum('modulo', MODULOS);
export const accionPermisoEnum = pgEnum('accion_permiso', ACCIONES);
export const categoriaDocumentoEnum = pgEnum('categoria_documento', CATEGORIAS);
export const alcanceOficinaEnum = pgEnum('alcance_oficina', ALCANCES_OFICINA);

/** Roles (docs/04 §3.4). Se desactivan, no se borran (BR-50). */
export const rol = pgTable('rol', {
  id: uuid('id').primaryKey(),
  codigo: varchar('codigo', { length: 30 }).notNull().unique(),
  nombre: text('nombre').notNull(),
  activo: boolean('activo').default(true).notNull(),
  creadoEn: fecha('creado_en').defaultNow().notNull(),
  creadoPor: uuid('creado_por'),
  actualizadoEn: fecha('actualizado_en')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  actualizadoPor: uuid('actualizado_por'),
});

/** Asignación de roles; quitar un rol lo desactiva (BR-50). */
export const usuarioRol = pgTable(
  'usuario_rol',
  {
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuario.id),
    rolId: uuid('rol_id')
      .notNull()
      .references(() => rol.id),
    activo: boolean('activo').default(true).notNull(),
    creadoEn: fecha('creado_en').defaultNow().notNull(),
    creadoPor: uuid('creado_por'),
    actualizadoEn: fecha('actualizado_en')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    actualizadoPor: uuid('actualizado_por'),
  },
  (t) => [primaryKey({ columns: [t.usuarioId, t.rolId] })],
);

export const claseValorEnum = pgEnum('clase_valor', CLASES_VALOR);
export const tipoDatoCampoEnum = pgEnum('tipo_dato_campo', TIPOS_DATO_CAMPO);

const auditoria = () => ({
  creadoEn: fecha('creado_en').defaultNow().notNull(),
  creadoPor: uuid('creado_por'),
  actualizadoEn: fecha('actualizado_en')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  actualizadoPor: uuid('actualizado_por'),
});

export const metodoExtraccionEnum = pgEnum('metodo_extraccion', ['ETIQUETA', 'PATRON']);
export const tipoMotivoEnum = pgEnum('tipo_motivo', TIPOS_MOTIVO);

/** Motivos de rechazo, devolución y anulación (BR-34, BR-35, BR-51). Se desactivan, no se borran. */
export const motivo = pgTable(
  'motivo',
  {
    id: uuid('id').primaryKey(),
    tipo: tipoMotivoEnum('tipo').notNull(),
    codigo: varchar('codigo', { length: 40 }).notNull(),
    descripcion: text('descripcion').notNull(),
    activo: boolean('activo').default(true).notNull(),
    ...auditoria(),
  },
  (t) => [unique('motivo_tipo_codigo').on(t.tipo, t.codigo)],
);

/** Días feriados (BR-46): no cuentan como hábiles mientras estén activos. */
export const feriado = pgTable('feriado', {
  id: uuid('id').primaryKey(),
  fecha: date('fecha', { mode: 'string' }).notNull().unique(),
  descripcion: text('descripcion').notNull(),
  activo: boolean('activo').default(true).notNull(),
  ...auditoria(),
});

/** Parámetros configurables (BR-90): las claves son fijas y su valor tiene un rango. */
export const parametro = pgTable('parametro', {
  clave: varchar('clave', { length: 50 }).primaryKey(),
  valor: jsonb('valor').$type<Json>().notNull(),
  descripcion: text('descripcion').notNull(),
  actualizadoEn: fecha('actualizado_en')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  actualizadoPor: uuid('actualizado_por'),
});

/** Tipo de documento (BR-11). La categoría y el código no cambian; se desactiva, no se borra. */
export const tipoDocumento = pgTable(
  'tipo_documento',
  {
    id: uuid('id').primaryKey(),
    categoria: categoriaDocumentoEnum('categoria').notNull(),
    codigo: varchar('codigo', { length: 20 }).notNull().unique(),
    claseValor: claseValorEnum('clase_valor'),
    nombre: varchar('nombre', { length: 120 }).notNull(),
    descripcion: text('descripcion'),
    confidencialPorDefecto: boolean('confidencial_por_defecto').default(false).notNull(),
    activo: boolean('activo').default(true).notNull(),
    ...auditoria(),
  },
  (t) => [
    check(
      'tipo_documento_clase_valor',
      sql`(${t.categoria} = 'VALOR') = (${t.claseValor} IS NOT NULL)`,
    ),
  ],
);

/** Subtipo (BR-15): solo de tipos de categoría `VALOR`, lo valida el servicio. */
export const subtipoDocumento = pgTable(
  'subtipo_documento',
  {
    id: uuid('id').primaryKey(),
    tipoDocumentoId: uuid('tipo_documento_id')
      .notNull()
      .references(() => tipoDocumento.id),
    codigo: varchar('codigo', { length: 20 }).notNull(),
    nombre: varchar('nombre', { length: 120 }).notNull(),
    activo: boolean('activo').default(true).notNull(),
    ...auditoria(),
  },
  (t) => [unique('subtipo_tipo_codigo').on(t.tipoDocumentoId, t.codigo)],
);

/** Campo adicional de un tipo (BR-18 a BR-22). Nunca se elimina: se desactiva (BR-21). */
export const campoDefinicion = pgTable(
  'campo_definicion',
  {
    id: uuid('id').primaryKey(),
    tipoDocumentoId: uuid('tipo_documento_id')
      .notNull()
      .references(() => tipoDocumento.id),
    clave: varchar('clave', { length: 50 }).notNull(),
    etiqueta: varchar('etiqueta', { length: 120 }).notNull(),
    tipoDato: tipoDatoCampoEnum('tipo_dato').notNull(),
    obligatorio: boolean('obligatorio').default(false).notNull(),
    orden: smallint('orden').notNull(),
    opciones: jsonb('opciones').$type<Json>(),
    validacion: jsonb('validacion').$type<Json>(),
    ayuda: varchar('ayuda', { length: 255 }),
    activo: boolean('activo').default(true).notNull(),
    ...auditoria(),
  },
  (t) => [unique('campo_tipo_clave').on(t.tipoDocumentoId, t.clave)],
);

/** Cómo se halla el valor de un campo en el texto del PDF (BR-25). Se desactiva, no se borra. */
export const reglaExtraccion = pgTable(
  'regla_extraccion',
  {
    id: uuid('id').primaryKey(),
    tipoDocumentoId: uuid('tipo_documento_id')
      .notNull()
      .references(() => tipoDocumento.id),
    campo: varchar('campo', { length: 50 }).notNull(),
    metodo: metodoExtraccionEnum('metodo').notNull(),
    etiqueta: varchar('etiqueta', { length: 120 }),
    patron: varchar('patron', { length: 500 }),
    activo: boolean('activo').default(true).notNull(),
    ...auditoria(),
  },
  (t) => [
    unique('regla_tipo_campo').on(t.tipoDocumentoId, t.campo),
    check(
      'regla_metodo_datos',
      sql`(${t.metodo} = 'ETIQUETA' AND ${t.etiqueta} IS NOT NULL AND ${t.patron} IS NULL) OR (${t.metodo} = 'PATRON' AND ${t.patron} IS NOT NULL AND ${t.etiqueta} IS NULL)`,
    ),
  ],
);

/**
 * Permisos de un rol (BR-60). `tipo_documento_id` apunta a `tipo_documento`. Revocar es
 * `activo = false` (BR-50).
 */
export const permiso = pgTable(
  'permiso',
  {
    id: uuid('id').primaryKey(),
    rolId: uuid('rol_id')
      .notNull()
      .references(() => rol.id),
    modulo: moduloEnum('modulo').notNull(),
    accion: accionPermisoEnum('accion').notNull(),
    categoria: categoriaDocumentoEnum('categoria'),
    tipoDocumentoId: uuid('tipo_documento_id').references(() => tipoDocumento.id),
    alcanceOficina: alcanceOficinaEnum('alcance_oficina').default('TODAS').notNull(),
    activo: boolean('activo').default(true).notNull(),
    creadoEn: fecha('creado_en').defaultNow().notNull(),
    creadoPor: uuid('creado_por'),
    actualizadoEn: fecha('actualizado_en')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    actualizadoPor: uuid('actualizado_por'),
  },
  (t) => [
    check('permiso_alcance_unico', sql`${t.categoria} IS NULL OR ${t.tipoDocumentoId} IS NULL`),
    unique('permiso_rol_modulo_accion_alcance')
      .on(t.rolId, t.modulo, t.accion, t.categoria, t.tipoDocumentoId)
      .nullsNotDistinct(),
  ],
);

/** Oficina (docs/04 §3.4). Toda oficina activa tiene jefe (BR-42); se desactiva, no se borra. */
export const area = pgTable(
  'area',
  {
    id: uuid('id').primaryKey(),
    codigo: varchar('codigo', { length: 30 }).notNull().unique(),
    nombre: text('nombre').notNull(),
    areaPadreId: uuid('area_padre_id').references((): AnyPgColumn => area.id),
    jefeUsuarioId: uuid('jefe_usuario_id').references((): AnyPgColumn => usuario.id),
    activo: boolean('activo').default(true).notNull(),
    creadoEn: fecha('creado_en').defaultNow().notNull(),
    creadoPor: uuid('creado_por'),
    actualizadoEn: fecha('actualizado_en')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    actualizadoPor: uuid('actualizado_por'),
  },
  (t) => [check('area_activa_con_jefe', sql`NOT ${t.activo} OR ${t.jefeUsuarioId} IS NOT NULL`)],
);

/** Proveedores y acreedores (BR-17). */
export const tercero = pgTable('tercero', {
  id: uuid('id').primaryKey(),
  tipoIdentificacion: varchar('tipo_identificacion', { length: 20 }).notNull(),
  identificacion: varchar('identificacion', { length: 40 }).notNull().unique(),
  razonSocial: text('razon_social').notNull(),
  correo: text('correo'),
  telefono: varchar('telefono', { length: 40 }),
  activo: boolean('activo').default(true).notNull(),
  creadoEn: fecha('creado_en').defaultNow().notNull(),
  creadoPor: uuid('creado_por'),
  actualizadoEn: fecha('actualizado_en')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  actualizadoPor: uuid('actualizado_por'),
});

export const estadoDocumentoEnum = pgEnum('estado_documento', ESTADOS_DOCUMENTO);
export const semaforoEnum = pgEnum('semaforo_documento', SEMAFOROS);
export const accionTramiteEnum = pgEnum('accion_tramite', ACCIONES_TRAMITE);

/**
 * Versión de un flujo (BR-30, BR-31). Nace aquí porque el documento la referencia al registrarse;
 * su configuración es de #21.
 */
export const flujo = pgTable(
  'flujo',
  {
    id: uuid('id').primaryKey(),
    tipoDocumentoId: uuid('tipo_documento_id')
      .notNull()
      .references(() => tipoDocumento.id),
    version: smallint('version').notNull(),
    vigente: boolean('vigente').default(true).notNull(),
    ...auditoria(),
  },
  (t) => [unique('flujo_tipo_version').on(t.tipoDocumentoId, t.version)],
);

/** Etapa de un flujo: oficina, rol responsable y validaciones (BR-30). Sin plazo propio (BR-45). */
export const etapa = pgTable(
  'etapa',
  {
    id: uuid('id').primaryKey(),
    flujoId: uuid('flujo_id')
      .notNull()
      .references(() => flujo.id),
    orden: smallint('orden').notNull(),
    nombre: varchar('nombre', { length: 120 }).notNull(),
    areaId: uuid('area_id')
      .notNull()
      .references(() => area.id),
    rolId: uuid('rol_id')
      .notNull()
      .references(() => rol.id),
    requiereComentario: boolean('requiere_comentario').default(false).notNull(),
    camposRequeridos: jsonb('campos_requeridos').$type<Json>().notNull().default([]),
    esAdicional: boolean('es_adicional').default(false).notNull(),
  },
  (t) => [unique('etapa_flujo_orden').on(t.flujoId, t.orden)],
);

/** Etapa que solo aplica si el monto alcanza el umbral (BR-38). */
export const umbralMonto = pgTable('umbral_monto', {
  id: uuid('id').primaryKey(),
  flujoId: uuid('flujo_id')
    .notNull()
    .references(() => flujo.id),
  montoDesde: numeric('monto_desde', { precision: 18, scale: 2 }).notNull(),
  etapaId: uuid('etapa_id')
    .notNull()
    .references(() => etapa.id),
});

/** Correlativo anual global (BR-02). Se incrementa dentro de la transacción del registro. */
export const secuenciaDocumento = pgTable('secuencia_documento', {
  anio: smallint('anio').primaryKey(),
  ultimo: integer('ultimo').notNull(),
});

/** Documento de ambas categorías (docs/04 §3.2). Nunca se borra (BR-50). */
export const documento = pgTable(
  'documento',
  {
    id: uuid('id').primaryKey(),
    numero: varchar('numero', { length: 16 }).notNull().unique(),
    anio: smallint('anio').notNull(),
    correlativo: integer('correlativo').notNull(),
    categoria: categoriaDocumentoEnum('categoria').notNull(),
    tipoDocumentoId: uuid('tipo_documento_id')
      .notNull()
      .references(() => tipoDocumento.id),
    subtipoDocumentoId: uuid('subtipo_documento_id').references(() => subtipoDocumento.id),
    remitente: varchar('remitente', { length: 200 }),
    destinatario: varchar('destinatario', { length: 200 }),
    asunto: varchar('asunto', { length: 300 }),
    monto: numeric('monto', { precision: 18, scale: 2 }),
    terceroId: uuid('tercero_id').references(() => tercero.id),
    fechaVencimiento: date('fecha_vencimiento', { mode: 'string' }),
    descripcion: text('descripcion').notNull(),
    datosExtra: jsonb('datos_extra').$type<Json>().notNull().default({}),
    confidencial: boolean('confidencial').default(false).notNull(),
    pdfOrigenNombre: varchar('pdf_origen_nombre', { length: 255 }),
    pdfOrigenSha256: char('pdf_origen_sha256', { length: 64 }),
    areaOrigenId: uuid('area_origen_id')
      .notNull()
      .references(() => area.id),
    areaActualId: uuid('area_actual_id').references(() => area.id),
    responsableUsuarioId: uuid('responsable_usuario_id').references(() => usuario.id),
    estado: estadoDocumentoEnum('estado').notNull(),
    flujoId: uuid('flujo_id').references(() => flujo.id),
    etapaActualId: uuid('etapa_actual_id').references(() => etapa.id),
    oficinaIngresoEn: fecha('oficina_ingreso_en'),
    oficinaVenceEn: fecha('oficina_vence_en'),
    semaforo: semaforoEnum('semaforo'),
    ...auditoria(),
  },
  (t) => [
    unique('documento_anio_correlativo').on(t.anio, t.correlativo),
    check(
      'documento_administrativo',
      sql`${t.categoria} <> 'ADMINISTRATIVO' OR (${t.remitente} IS NOT NULL AND ${t.destinatario} IS NOT NULL AND ${t.asunto} IS NOT NULL AND ${t.monto} IS NULL AND ${t.terceroId} IS NULL AND ${t.subtipoDocumentoId} IS NULL AND ${t.fechaVencimiento} IS NULL)`,
    ),
    check(
      'documento_valor',
      sql`${t.categoria} <> 'VALOR' OR (${t.subtipoDocumentoId} IS NOT NULL AND ${t.monto} > 0 AND ${t.terceroId} IS NOT NULL AND ${t.remitente} IS NULL AND ${t.destinatario} IS NULL AND ${t.asunto} IS NULL)`,
    ),
    index('documento_categoria_estado').on(t.categoria, t.estado),
    index('documento_tipo').on(t.tipoDocumentoId),
    index('documento_area_semaforo').on(t.areaActualId, t.semaforo),
    index('documento_area_origen').on(t.areaOrigenId),
    index('documento_pdf_sha256').on(t.pdfOrigenSha256),
    index('documento_tercero').on(t.terceroId),
    index('documento_creado_en').on(t.creadoEn),
  ],
);

/** Movimiento de tramitación: solo inserción (BR-39). */
export const movimiento = pgTable(
  'movimiento',
  {
    id: uuid('id').primaryKey(),
    documentoId: uuid('documento_id')
      .notNull()
      .references(() => documento.id),
    etapaId: uuid('etapa_id').references(() => etapa.id),
    areaId: uuid('area_id').references(() => area.id),
    accion: accionTramiteEnum('accion').notNull(),
    etapaDestinoId: uuid('etapa_destino_id').references(() => etapa.id),
    usuarioDestinoId: uuid('usuario_destino_id').references(() => usuario.id),
    motivoId: uuid('motivo_id').references(() => motivo.id),
    estadoAnterior: estadoDocumentoEnum('estado_anterior'),
    estadoNuevo: estadoDocumentoEnum('estado_nuevo').notNull(),
    comentario: text('comentario'),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuario.id),
    ocurridoEn: fecha('ocurrido_en').notNull(),
    duracionOficinaSeg: integer('duracion_oficina_seg'),
    vencido: boolean('vencido').default(false).notNull(),
  },
  (t) => [
    index('movimiento_documento').on(t.documentoId, t.ocurridoEn),
    index('movimiento_area_accion').on(t.areaId, t.accion, t.ocurridoEn),
    index('movimiento_usuario').on(t.usuarioId, t.ocurridoEn),
  ],
);

/**
 * Sello diario de la bitácora (BR-75): el último id y hash de las 23:59 de Panamá, que el auditor
 * guarda fuera del sistema. Solo se inserta; un trigger rechaza cambiarlo o borrarlo (BR-71).
 */
export const selloBitacora = pgTable('sello_bitacora', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  generadoEn: fecha('generado_en').notNull(),
  ultimoBitacoraId: bigint('ultimo_bitacora_id', { mode: 'number' }).notNull(),
  ultimoHash: char('ultimo_hash', { length: 64 }).notNull(),
  /** Los usuarios avisados (ids). */
  notificados: jsonb('notificados').$type<string[]>().notNull(),
});

export const tipoNotificacionEnum = pgEnum('tipo_notificacion', TIPOS_NOTIFICACION);

/** Aviso a un usuario (BR-48, BR-75). Solo se inserta; lo único que cambia es `leida`. */
export const notificacion = pgTable(
  'notificacion',
  {
    id: uuid('id').primaryKey(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuario.id),
    documentoId: uuid('documento_id').references(() => documento.id),
    /** La etapa afectada por un aviso `CONFIG_FLUJO` (BR-43). */
    etapaId: uuid('etapa_id').references(() => etapa.id),
    /** El sello avisado en un `SELLO_BITACORA` (BR-75). */
    selloId: bigint('sello_id', { mode: 'number' }).references(() => selloBitacora.id),
    tipo: tipoNotificacionEnum('tipo').notNull(),
    leida: boolean('leida').default(false).notNull(),
    creadaEn: fecha('creada_en').defaultNow().notNull(),
  },
  (t) => [
    index('notificacion_usuario').on(t.usuarioId, t.leida, t.creadaEn),
    // Un aviso de configuración por usuario y etapa: el job no lo repite (docs/07 §8.4).
    uniqueIndex('notificacion_config_flujo')
      .on(t.usuarioId, t.etapaId)
      .where(sql`${t.tipo} = 'CONFIG_FLUJO'`),
  ],
);

export const relacionExpedienteEnum = pgEnum('relacion_expediente', RELACIONES_EXPEDIENTE);

/** Correlativo anual de los expedientes, independiente del de los documentos (BR-95). */
export const secuenciaExpediente = pgTable('secuencia_expediente', {
  anio: smallint('anio').primaryKey(),
  ultimo: integer('ultimo').notNull(),
});

/** Agrupa documentos relacionados. Nunca se borra (BR-50, BR-95). */
export const expediente = pgTable('expediente', {
  id: uuid('id').primaryKey(),
  codigo: varchar('codigo', { length: 16 }).notNull().unique(),
  titulo: varchar('titulo', { length: 200 }).notNull(),
  descripcion: text('descripcion'),
  activo: boolean('activo').default(true).notNull(),
  ...auditoria(),
});

/** Vínculo documento-expediente; desvincular lo marca inactivo y volver a vincular lo reactiva. */
export const documentoExpediente = pgTable(
  'documento_expediente',
  {
    expedienteId: uuid('expediente_id')
      .notNull()
      .references(() => expediente.id),
    documentoId: uuid('documento_id')
      .notNull()
      .references(() => documento.id),
    relacion: relacionExpedienteEnum('relacion').notNull(),
    activo: boolean('activo').default(true).notNull(),
    ...auditoria(),
  },
  (t) => [
    primaryKey({ columns: [t.expedienteId, t.documentoId] }),
    index('documento_expediente_documento').on(t.documentoId),
  ],
);
