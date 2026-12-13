CREATE TYPE "public"."accion_tramite" AS ENUM('REGISTRAR', 'APROBAR', 'RECHAZAR', 'DEVOLVER', 'REENVIAR', 'REASIGNAR', 'ARCHIVAR', 'ANULAR');--> statement-breakpoint
CREATE TYPE "public"."estado_documento" AS ENUM('EN_TRAMITE', 'DEVUELTO', 'FINALIZADO', 'RECHAZADO', 'ARCHIVADO', 'ANULADO');--> statement-breakpoint
CREATE TYPE "public"."semaforo_documento" AS ENUM('EN_TIEMPO', 'POR_VENCER', 'VENCIDO');--> statement-breakpoint
CREATE TABLE "documento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"numero" varchar(16) NOT NULL,
	"anio" smallint NOT NULL,
	"correlativo" integer NOT NULL,
	"categoria" "categoria_documento" NOT NULL,
	"tipo_documento_id" uuid NOT NULL,
	"subtipo_documento_id" uuid,
	"remitente" varchar(200),
	"destinatario" varchar(200),
	"asunto" varchar(300),
	"monto" numeric(18, 2),
	"tercero_id" uuid,
	"fecha_vencimiento" date,
	"descripcion" text NOT NULL,
	"datos_extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"confidencial" boolean DEFAULT false NOT NULL,
	"pdf_origen_nombre" varchar(255),
	"pdf_origen_sha256" char(64),
	"area_origen_id" uuid NOT NULL,
	"area_actual_id" uuid,
	"responsable_usuario_id" uuid,
	"estado" "estado_documento" NOT NULL,
	"flujo_id" uuid,
	"etapa_actual_id" uuid,
	"oficina_ingreso_en" timestamp with time zone,
	"oficina_vence_en" timestamp with time zone,
	"semaforo" "semaforo_documento",
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "documento_numero_unique" UNIQUE("numero"),
	CONSTRAINT "documento_anio_correlativo" UNIQUE("anio","correlativo"),
	CONSTRAINT "documento_administrativo" CHECK ("documento"."categoria" <> 'ADMINISTRATIVO' OR ("documento"."remitente" IS NOT NULL AND "documento"."destinatario" IS NOT NULL AND "documento"."asunto" IS NOT NULL AND "documento"."monto" IS NULL AND "documento"."tercero_id" IS NULL AND "documento"."subtipo_documento_id" IS NULL AND "documento"."fecha_vencimiento" IS NULL)),
	CONSTRAINT "documento_valor" CHECK ("documento"."categoria" <> 'VALOR' OR ("documento"."subtipo_documento_id" IS NOT NULL AND "documento"."monto" > 0 AND "documento"."tercero_id" IS NOT NULL AND "documento"."remitente" IS NULL AND "documento"."destinatario" IS NULL AND "documento"."asunto" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "etapa" (
	"id" uuid PRIMARY KEY NOT NULL,
	"flujo_id" uuid NOT NULL,
	"orden" smallint NOT NULL,
	"nombre" varchar(120) NOT NULL,
	"area_id" uuid NOT NULL,
	"rol_id" uuid NOT NULL,
	"requiere_comentario" boolean DEFAULT false NOT NULL,
	"campos_requeridos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"es_adicional" boolean DEFAULT false NOT NULL,
	CONSTRAINT "etapa_flujo_orden" UNIQUE("flujo_id","orden")
);
--> statement-breakpoint
CREATE TABLE "flujo" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tipo_documento_id" uuid NOT NULL,
	"version" smallint NOT NULL,
	"vigente" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "flujo_tipo_version" UNIQUE("tipo_documento_id","version")
);
--> statement-breakpoint
CREATE TABLE "movimiento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"documento_id" uuid NOT NULL,
	"etapa_id" uuid,
	"area_id" uuid,
	"accion" "accion_tramite" NOT NULL,
	"etapa_destino_id" uuid,
	"usuario_destino_id" uuid,
	"motivo_id" uuid,
	"estado_anterior" "estado_documento",
	"estado_nuevo" "estado_documento" NOT NULL,
	"comentario" text,
	"usuario_id" uuid NOT NULL,
	"ocurrido_en" timestamp with time zone NOT NULL,
	"duracion_oficina_seg" integer,
	"vencido" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "secuencia_documento" (
	"anio" smallint PRIMARY KEY NOT NULL,
	"ultimo" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "umbral_monto" (
	"id" uuid PRIMARY KEY NOT NULL,
	"flujo_id" uuid NOT NULL,
	"monto_desde" numeric(18, 2) NOT NULL,
	"etapa_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_tipo_documento_id_tipo_documento_id_fk" FOREIGN KEY ("tipo_documento_id") REFERENCES "public"."tipo_documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_subtipo_documento_id_subtipo_documento_id_fk" FOREIGN KEY ("subtipo_documento_id") REFERENCES "public"."subtipo_documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_tercero_id_tercero_id_fk" FOREIGN KEY ("tercero_id") REFERENCES "public"."tercero"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_area_origen_id_area_id_fk" FOREIGN KEY ("area_origen_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_area_actual_id_area_id_fk" FOREIGN KEY ("area_actual_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_responsable_usuario_id_usuario_id_fk" FOREIGN KEY ("responsable_usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_flujo_id_flujo_id_fk" FOREIGN KEY ("flujo_id") REFERENCES "public"."flujo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_etapa_actual_id_etapa_id_fk" FOREIGN KEY ("etapa_actual_id") REFERENCES "public"."etapa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etapa" ADD CONSTRAINT "etapa_flujo_id_flujo_id_fk" FOREIGN KEY ("flujo_id") REFERENCES "public"."flujo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etapa" ADD CONSTRAINT "etapa_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etapa" ADD CONSTRAINT "etapa_rol_id_rol_id_fk" FOREIGN KEY ("rol_id") REFERENCES "public"."rol"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flujo" ADD CONSTRAINT "flujo_tipo_documento_id_tipo_documento_id_fk" FOREIGN KEY ("tipo_documento_id") REFERENCES "public"."tipo_documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_documento_id_documento_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_etapa_id_etapa_id_fk" FOREIGN KEY ("etapa_id") REFERENCES "public"."etapa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_area_id_area_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."area"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_etapa_destino_id_etapa_id_fk" FOREIGN KEY ("etapa_destino_id") REFERENCES "public"."etapa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_usuario_destino_id_usuario_id_fk" FOREIGN KEY ("usuario_destino_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_motivo_id_motivo_id_fk" FOREIGN KEY ("motivo_id") REFERENCES "public"."motivo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimiento" ADD CONSTRAINT "movimiento_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "umbral_monto" ADD CONSTRAINT "umbral_monto_flujo_id_flujo_id_fk" FOREIGN KEY ("flujo_id") REFERENCES "public"."flujo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "umbral_monto" ADD CONSTRAINT "umbral_monto_etapa_id_etapa_id_fk" FOREIGN KEY ("etapa_id") REFERENCES "public"."etapa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documento_categoria_estado" ON "documento" USING btree ("categoria","estado");--> statement-breakpoint
CREATE INDEX "documento_tipo" ON "documento" USING btree ("tipo_documento_id");--> statement-breakpoint
CREATE INDEX "documento_area_semaforo" ON "documento" USING btree ("area_actual_id","semaforo");--> statement-breakpoint
CREATE INDEX "documento_area_origen" ON "documento" USING btree ("area_origen_id");--> statement-breakpoint
CREATE INDEX "documento_pdf_sha256" ON "documento" USING btree ("pdf_origen_sha256");--> statement-breakpoint
CREATE INDEX "documento_tercero" ON "documento" USING btree ("tercero_id");--> statement-breakpoint
CREATE INDEX "documento_creado_en" ON "documento" USING btree ("creado_en");--> statement-breakpoint
CREATE INDEX "movimiento_documento" ON "movimiento" USING btree ("documento_id","ocurrido_en");--> statement-breakpoint
CREATE INDEX "movimiento_area_accion" ON "movimiento" USING btree ("area_id","accion","ocurrido_en");--> statement-breakpoint
CREATE INDEX "movimiento_usuario" ON "movimiento" USING btree ("usuario_id","ocurrido_en");--> statement-breakpoint
CREATE INDEX "documento_datos_extra_gin" ON "documento" USING gin ("datos_extra");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "flujo", "etapa", "umbral_monto", "documento", "secuencia_documento" TO sgd_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "movimiento" TO sgd_app;
