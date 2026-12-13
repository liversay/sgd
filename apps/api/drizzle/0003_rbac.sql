CREATE TYPE "public"."accion_permiso" AS ENUM('VER', 'VER_CONFIDENCIAL', 'CREAR', 'EDITAR', 'APROBAR', 'RECHAZAR', 'DEVOLVER', 'REENVIAR', 'REASIGNAR', 'ARCHIVAR', 'ANULAR', 'EXPORTAR', 'VERIFICAR', 'CONFIGURAR');--> statement-breakpoint
CREATE TYPE "public"."alcance_oficina" AS ENUM('TODAS', 'PROPIA');--> statement-breakpoint
CREATE TYPE "public"."categoria_documento" AS ENUM('ADMINISTRATIVO', 'VALOR');--> statement-breakpoint
CREATE TYPE "public"."modulo" AS ENUM('REGISTRO', 'TRAMITACION', 'SEGUIMIENTO', 'EXPEDIENTES', 'TIPOS_CAMPOS', 'ADMINISTRACION', 'SEGURIDAD', 'AUDITORIA', 'SIG');--> statement-breakpoint
CREATE TABLE "permiso" (
	"id" uuid PRIMARY KEY NOT NULL,
	"rol_id" uuid NOT NULL,
	"modulo" "modulo" NOT NULL,
	"accion" "accion_permiso" NOT NULL,
	"categoria" "categoria_documento",
	"tipo_documento_id" uuid,
	"alcance_oficina" "alcance_oficina" DEFAULT 'TODAS' NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "permiso_rol_modulo_accion_alcance" UNIQUE NULLS NOT DISTINCT("rol_id","modulo","accion","categoria","tipo_documento_id"),
	CONSTRAINT "permiso_alcance_unico" CHECK ("permiso"."categoria" IS NULL OR "permiso"."tipo_documento_id" IS NULL)
);
--> statement-breakpoint
CREATE TABLE "rol" (
	"id" uuid PRIMARY KEY NOT NULL,
	"codigo" varchar(30) NOT NULL,
	"nombre" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "rol_codigo_unique" UNIQUE("codigo")
);
--> statement-breakpoint
CREATE TABLE "usuario_rol" (
	"usuario_id" uuid NOT NULL,
	"rol_id" uuid NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "usuario_rol_usuario_id_rol_id_pk" PRIMARY KEY("usuario_id","rol_id")
);
--> statement-breakpoint
ALTER TABLE "permiso" ADD CONSTRAINT "permiso_rol_id_rol_id_fk" FOREIGN KEY ("rol_id") REFERENCES "public"."rol"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario_rol" ADD CONSTRAINT "usuario_rol_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario_rol" ADD CONSTRAINT "usuario_rol_rol_id_rol_id_fk" FOREIGN KEY ("rol_id") REFERENCES "public"."rol"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Privilegios de sgd_app (docs/06 §8.7): sin DELETE, nada se borra (BR-50).
GRANT SELECT, INSERT, UPDATE ON "rol" TO sgd_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "permiso" TO sgd_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "usuario_rol" TO sgd_app;--> statement-breakpoint
-- Los 7 roles y su matriz por defecto (docs/06 §5). ids con gen_random_uuid(): PostgreSQL 13 o superior.
INSERT INTO "rol" ("id", "codigo", "nombre") VALUES
	(gen_random_uuid(), 'REGISTRADOR', 'Registrador'),
	(gen_random_uuid(), 'REVISOR', 'Revisor'),
	(gen_random_uuid(), 'APROBADOR', 'Aprobador (jefe de oficina)'),
	(gen_random_uuid(), 'CONSULTA', 'Consulta'),
	(gen_random_uuid(), 'GERENCIA', 'Gerencia'),
	(gen_random_uuid(), 'ADMIN', 'Administrador'),
	(gen_random_uuid(), 'AUDITOR', 'Auditor');--> statement-breakpoint
INSERT INTO "permiso" ("id", "rol_id", "modulo", "accion", "categoria", "alcance_oficina")
SELECT gen_random_uuid(), r."id", v.modulo::"modulo", v.accion::"accion_permiso", v.categoria::"categoria_documento", v.alcance::"alcance_oficina"
FROM (VALUES
	('REGISTRADOR', 'REGISTRO', 'VER', NULL, 'TODAS'),
	('REGISTRADOR', 'REGISTRO', 'CREAR', NULL, 'TODAS'),
	('REGISTRADOR', 'REGISTRO', 'EDITAR', NULL, 'TODAS'),
	('REGISTRADOR', 'TRAMITACION', 'REENVIAR', NULL, 'TODAS'),
	('REGISTRADOR', 'TRAMITACION', 'ANULAR', 'ADMINISTRATIVO', 'TODAS'),
	('REGISTRADOR', 'SEGUIMIENTO', 'VER', NULL, 'TODAS'),
	('REGISTRADOR', 'EXPEDIENTES', 'VER', NULL, 'TODAS'),
	('REGISTRADOR', 'EXPEDIENTES', 'CREAR', NULL, 'TODAS'),
	('REGISTRADOR', 'EXPEDIENTES', 'EDITAR', NULL, 'TODAS'),
	('REGISTRADOR', 'ADMINISTRACION', 'CREAR', 'VALOR', 'TODAS'),
	('REVISOR', 'REGISTRO', 'VER', NULL, 'TODAS'),
	('REVISOR', 'REGISTRO', 'EDITAR', NULL, 'TODAS'),
	('REVISOR', 'TRAMITACION', 'VER', NULL, 'TODAS'),
	('REVISOR', 'TRAMITACION', 'APROBAR', NULL, 'TODAS'),
	('REVISOR', 'TRAMITACION', 'RECHAZAR', NULL, 'TODAS'),
	('REVISOR', 'TRAMITACION', 'DEVOLVER', NULL, 'TODAS'),
	('REVISOR', 'TRAMITACION', 'REENVIAR', NULL, 'TODAS'),
	('REVISOR', 'SEGUIMIENTO', 'VER', NULL, 'TODAS'),
	('REVISOR', 'EXPEDIENTES', 'VER', NULL, 'TODAS'),
	('REVISOR', 'EXPEDIENTES', 'CREAR', NULL, 'TODAS'),
	('REVISOR', 'EXPEDIENTES', 'EDITAR', NULL, 'TODAS'),
	('APROBADOR', 'REGISTRO', 'VER', NULL, 'PROPIA'),
	('APROBADOR', 'REGISTRO', 'EDITAR', NULL, 'PROPIA'),
	('APROBADOR', 'TRAMITACION', 'VER', NULL, 'PROPIA'),
	('APROBADOR', 'TRAMITACION', 'APROBAR', NULL, 'PROPIA'),
	('APROBADOR', 'TRAMITACION', 'RECHAZAR', NULL, 'PROPIA'),
	('APROBADOR', 'TRAMITACION', 'DEVOLVER', NULL, 'PROPIA'),
	('APROBADOR', 'TRAMITACION', 'REENVIAR', NULL, 'PROPIA'),
	('APROBADOR', 'TRAMITACION', 'REASIGNAR', NULL, 'PROPIA'),
	('APROBADOR', 'TRAMITACION', 'ARCHIVAR', NULL, 'PROPIA'),
	('APROBADOR', 'TRAMITACION', 'ANULAR', NULL, 'PROPIA'),
	('APROBADOR', 'SEGUIMIENTO', 'VER', NULL, 'PROPIA'),
	('APROBADOR', 'SEGUIMIENTO', 'EXPORTAR', NULL, 'PROPIA'),
	('APROBADOR', 'EXPEDIENTES', 'VER', NULL, 'PROPIA'),
	('APROBADOR', 'EXPEDIENTES', 'CREAR', NULL, 'PROPIA'),
	('APROBADOR', 'EXPEDIENTES', 'EDITAR', NULL, 'PROPIA'),
	('APROBADOR', 'EXPEDIENTES', 'EXPORTAR', NULL, 'PROPIA'),
	('APROBADOR', 'SIG', 'VER', NULL, 'PROPIA'),
	('APROBADOR', 'SIG', 'EXPORTAR', NULL, 'PROPIA'),
	('CONSULTA', 'SEGUIMIENTO', 'VER', NULL, 'TODAS'),
	('CONSULTA', 'EXPEDIENTES', 'VER', NULL, 'TODAS'),
	('GERENCIA', 'SEGUIMIENTO', 'VER', NULL, 'TODAS'),
	('GERENCIA', 'SEGUIMIENTO', 'EXPORTAR', NULL, 'TODAS'),
	('GERENCIA', 'EXPEDIENTES', 'VER', NULL, 'TODAS'),
	('GERENCIA', 'EXPEDIENTES', 'EXPORTAR', NULL, 'TODAS'),
	('GERENCIA', 'SIG', 'VER', NULL, 'TODAS'),
	('GERENCIA', 'SIG', 'EXPORTAR', NULL, 'TODAS'),
	('ADMIN', 'REGISTRO', 'VER', NULL, 'TODAS'),
	('ADMIN', 'TRAMITACION', 'ANULAR', NULL, 'TODAS'),
	('ADMIN', 'SEGUIMIENTO', 'VER', NULL, 'TODAS'),
	('ADMIN', 'EXPEDIENTES', 'VER', NULL, 'TODAS'),
	('ADMIN', 'EXPEDIENTES', 'VER_CONFIDENCIAL', NULL, 'TODAS'),
	('ADMIN', 'TIPOS_CAMPOS', 'VER', NULL, 'TODAS'),
	('ADMIN', 'TIPOS_CAMPOS', 'CREAR', NULL, 'TODAS'),
	('ADMIN', 'TIPOS_CAMPOS', 'EDITAR', NULL, 'TODAS'),
	('ADMIN', 'ADMINISTRACION', 'VER', NULL, 'TODAS'),
	('ADMIN', 'ADMINISTRACION', 'CREAR', NULL, 'TODAS'),
	('ADMIN', 'ADMINISTRACION', 'EDITAR', NULL, 'TODAS'),
	('ADMIN', 'ADMINISTRACION', 'CONFIGURAR', NULL, 'TODAS'),
	('ADMIN', 'SEGURIDAD', 'VER', NULL, 'TODAS'),
	('ADMIN', 'SEGURIDAD', 'CREAR', NULL, 'TODAS'),
	('ADMIN', 'SEGURIDAD', 'EDITAR', NULL, 'TODAS'),
	('ADMIN', 'SEGURIDAD', 'CONFIGURAR', NULL, 'TODAS'),
	('AUDITOR', 'REGISTRO', 'VER', NULL, 'TODAS'),
	('AUDITOR', 'SEGUIMIENTO', 'VER', NULL, 'TODAS'),
	('AUDITOR', 'SEGUIMIENTO', 'EXPORTAR', NULL, 'TODAS'),
	('AUDITOR', 'EXPEDIENTES', 'VER', NULL, 'TODAS'),
	('AUDITOR', 'EXPEDIENTES', 'VER_CONFIDENCIAL', NULL, 'TODAS'),
	('AUDITOR', 'EXPEDIENTES', 'EXPORTAR', NULL, 'TODAS'),
	('AUDITOR', 'TIPOS_CAMPOS', 'VER', NULL, 'TODAS'),
	('AUDITOR', 'ADMINISTRACION', 'VER', NULL, 'TODAS'),
	('AUDITOR', 'SEGURIDAD', 'VER', NULL, 'TODAS'),
	('AUDITOR', 'AUDITORIA', 'VER', NULL, 'TODAS'),
	('AUDITOR', 'AUDITORIA', 'VERIFICAR', NULL, 'TODAS'),
	('AUDITOR', 'AUDITORIA', 'EXPORTAR', NULL, 'TODAS'),
	('AUDITOR', 'SIG', 'VER', NULL, 'TODAS')
) AS v(rol, modulo, accion, categoria, alcance)
JOIN "rol" r ON r."codigo" = v.rol;
