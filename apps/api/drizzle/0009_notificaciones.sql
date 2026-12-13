CREATE TYPE "public"."tipo_notificacion" AS ENUM('ASIGNADO', 'POR_VENCER', 'VENCIDO', 'DEVUELTO', 'FINALIZADO', 'RECHAZADO', 'ANULADO', 'SELLO_BITACORA', 'CONFIG_FLUJO');--> statement-breakpoint
CREATE TABLE "notificacion" (
	"id" uuid PRIMARY KEY NOT NULL,
	"usuario_id" uuid NOT NULL,
	"documento_id" uuid,
	"tipo" "tipo_notificacion" NOT NULL,
	"leida" boolean DEFAULT false NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_documento_id_documento_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notificacion_usuario" ON "notificacion" USING btree ("usuario_id","leida","creada_en");--> statement-breakpoint
GRANT SELECT, INSERT ON "notificacion" TO sgd_app;--> statement-breakpoint
GRANT UPDATE ("leida") ON "notificacion" TO sgd_app;
