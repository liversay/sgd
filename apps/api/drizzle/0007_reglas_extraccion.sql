CREATE TYPE "public"."metodo_extraccion" AS ENUM('ETIQUETA', 'PATRON');--> statement-breakpoint
CREATE TABLE "regla_extraccion" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tipo_documento_id" uuid NOT NULL,
	"campo" varchar(50) NOT NULL,
	"metodo" "metodo_extraccion" NOT NULL,
	"etiqueta" varchar(120),
	"patron" varchar(500),
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "regla_tipo_campo" UNIQUE("tipo_documento_id","campo"),
	CONSTRAINT "regla_metodo_datos" CHECK (("regla_extraccion"."metodo" = 'ETIQUETA' AND "regla_extraccion"."etiqueta" IS NOT NULL AND "regla_extraccion"."patron" IS NULL) OR ("regla_extraccion"."metodo" = 'PATRON' AND "regla_extraccion"."patron" IS NOT NULL AND "regla_extraccion"."etiqueta" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "regla_extraccion" ADD CONSTRAINT "regla_extraccion_tipo_documento_id_tipo_documento_id_fk" FOREIGN KEY ("tipo_documento_id") REFERENCES "public"."tipo_documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "regla_extraccion" TO sgd_app;
