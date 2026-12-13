// Esquema de Drizzle (docs/04-modelo-de-datos.md).
//
// Las tablas `user`, `session`, `account`, `verification` y `rate_limit` salen de la CLI de Better Auth
// y se ajustaron a docs/04: ids `uuid` (UUID v7, los genera `uuidV7`), fechas `timestamptz` y nombres
// en snake_case. Es un ajuste de tipos, no de estructura. Para regenerarlas tras actualizar Better Auth:
//   pnpm dlx auth@<versión> generate --config apps/api/src/infraestructura/auth/config-cli.ts \
//     --output <archivo temporal>
// y volver a aplicar los mismos ajustes sobre el resultado.
import { relations } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  char,
  index,
  inet,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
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
 * `area_id` es nulo y sin clave foránea hasta que #17 cree `area` y la vincule.
 */
export const usuario = pgTable('usuario', {
  id: uuid('id')
    .primaryKey()
    .references(() => user.id),
  areaId: uuid('area_id'),
  nombreCompleto: text('nombre_completo').notNull(),
  cargo: text('cargo'),
  activo: boolean('activo').default(true).notNull(),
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
