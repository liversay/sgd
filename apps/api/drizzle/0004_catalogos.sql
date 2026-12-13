CREATE TABLE "area" (
	"id" uuid PRIMARY KEY NOT NULL,
	"codigo" varchar(30) NOT NULL,
	"nombre" text NOT NULL,
	"area_padre_id" uuid,
	"jefe_usuario_id" uuid,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "area_codigo_unique" UNIQUE("codigo"),
	CONSTRAINT "area_activa_con_jefe" CHECK (NOT "area"."activo" OR "area"."jefe_usuario_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "tercero" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tipo_identificacion" varchar(20) NOT NULL,
	"identificacion" varchar(40) NOT NULL,
	"razon_social" text NOT NULL,
	"correo" text,
	"telefono" varchar(40),
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "tercero_identificacion_unique" UNIQUE("identificacion")
);
--> statement-breakpoint
ALTER TABLE "usuario" ADD COLUMN "debe_cambiar_contrasena" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "area" ADD CONSTRAINT "area_area_padre_id_area_id_fk" FOREIGN KEY ("area_padre_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "area" ADD CONSTRAINT "area_jefe_usuario_id_usuario_id_fk" FOREIGN KEY ("jefe_usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Privilegios de sgd_app (docs/06 §8.7): sin DELETE, nada se borra (BR-50).
GRANT SELECT, INSERT, UPDATE ON "area" TO sgd_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "tercero" TO sgd_app;
