CREATE TYPE "public"."relacion_expediente" AS ENUM('PRINCIPAL', 'ANEXO', 'RESPUESTA', 'REFERENCIA');--> statement-breakpoint
CREATE TABLE "documento_expediente" (
	"expediente_id" uuid NOT NULL,
	"documento_id" uuid NOT NULL,
	"relacion" "relacion_expediente" NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "documento_expediente_expediente_id_documento_id_pk" PRIMARY KEY("expediente_id","documento_id")
);
--> statement-breakpoint
CREATE TABLE "expediente" (
	"id" uuid PRIMARY KEY NOT NULL,
	"codigo" varchar(16) NOT NULL,
	"titulo" varchar(200) NOT NULL,
	"descripcion" text,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "expediente_codigo_unique" UNIQUE("codigo")
);
--> statement-breakpoint
CREATE TABLE "secuencia_expediente" (
	"anio" smallint PRIMARY KEY NOT NULL,
	"ultimo" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documento_expediente" ADD CONSTRAINT "documento_expediente_expediente_id_expediente_id_fk" FOREIGN KEY ("expediente_id") REFERENCES "public"."expediente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento_expediente" ADD CONSTRAINT "documento_expediente_documento_id_documento_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documento_expediente_documento" ON "documento_expediente" USING btree ("documento_id");
GRANT SELECT, INSERT, UPDATE ON "expediente", "documento_expediente", "secuencia_expediente" TO sgd_app;