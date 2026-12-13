CREATE TYPE "public"."clase_valor" AS ENUM('ORDEN_COMPRA', 'COBRO', 'CONTRATO', 'OTRO');--> statement-breakpoint
CREATE TYPE "public"."tipo_dato_campo" AS ENUM('texto', 'texto_largo', 'numero', 'decimal', 'fecha', 'booleano', 'lista', 'lista_multiple');--> statement-breakpoint
CREATE TABLE "campo_definicion" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tipo_documento_id" uuid NOT NULL,
	"clave" varchar(50) NOT NULL,
	"etiqueta" varchar(120) NOT NULL,
	"tipo_dato" "tipo_dato_campo" NOT NULL,
	"obligatorio" boolean DEFAULT false NOT NULL,
	"orden" smallint NOT NULL,
	"opciones" jsonb,
	"validacion" jsonb,
	"ayuda" varchar(255),
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "campo_tipo_clave" UNIQUE("tipo_documento_id","clave")
);
--> statement-breakpoint
CREATE TABLE "subtipo_documento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tipo_documento_id" uuid NOT NULL,
	"codigo" varchar(20) NOT NULL,
	"nombre" varchar(120) NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "subtipo_tipo_codigo" UNIQUE("tipo_documento_id","codigo")
);
--> statement-breakpoint
CREATE TABLE "tipo_documento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"categoria" "categoria_documento" NOT NULL,
	"codigo" varchar(20) NOT NULL,
	"clase_valor" "clase_valor",
	"nombre" varchar(120) NOT NULL,
	"descripcion" text,
	"confidencial_por_defecto" boolean DEFAULT false NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "tipo_documento_codigo_unique" UNIQUE("codigo"),
	CONSTRAINT "tipo_documento_clase_valor" CHECK (("tipo_documento"."categoria" = 'VALOR') = ("tipo_documento"."clase_valor" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "campo_definicion" ADD CONSTRAINT "campo_definicion_tipo_documento_id_tipo_documento_id_fk" FOREIGN KEY ("tipo_documento_id") REFERENCES "public"."tipo_documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subtipo_documento" ADD CONSTRAINT "subtipo_documento_tipo_documento_id_tipo_documento_id_fk" FOREIGN KEY ("tipo_documento_id") REFERENCES "public"."tipo_documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permiso" ADD CONSTRAINT "permiso_tipo_documento_id_tipo_documento_id_fk" FOREIGN KEY ("tipo_documento_id") REFERENCES "public"."tipo_documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "tipo_documento", "subtipo_documento", "campo_definicion" TO sgd_app;
