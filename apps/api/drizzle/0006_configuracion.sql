CREATE TYPE "public"."tipo_motivo" AS ENUM('RECHAZO', 'DEVOLUCION', 'ANULACION');--> statement-breakpoint
CREATE TABLE "feriado" (
	"id" uuid PRIMARY KEY NOT NULL,
	"fecha" date NOT NULL,
	"descripcion" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "feriado_fecha_unique" UNIQUE("fecha")
);
--> statement-breakpoint
CREATE TABLE "motivo" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tipo" "tipo_motivo" NOT NULL,
	"codigo" varchar(40) NOT NULL,
	"descripcion" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_por" uuid,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid,
	CONSTRAINT "motivo_tipo_codigo" UNIQUE("tipo","codigo")
);
--> statement-breakpoint
CREATE TABLE "parametro" (
	"clave" varchar(50) PRIMARY KEY NOT NULL,
	"valor" jsonb NOT NULL,
	"descripcion" text NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_por" uuid
);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "motivo", "feriado", "parametro" TO sgd_app;--> statement-breakpoint
INSERT INTO "parametro" ("clave", "valor", "descripcion") VALUES
	('zona_horaria', '"America/Panama"', 'Zona horaria de los plazos y del correlativo (fija en el MVP)'),
	('plazo_oficina_dias', '30', 'Plazo por oficina, en días hábiles'),
	('semaforo_porcentaje_aviso', '75', 'Porcentaje del plazo en que el semáforo pasa a «por vencer»'),
	('pdf_max_mb', '20', 'Tamaño máximo del PDF, en MB'),
	('job_plazos_minutos', '15', 'Intervalo del job de plazos, en minutos'),
	('login_max_intentos', '5', 'Intentos de inicio de sesión antes del bloqueo'),
	('login_bloqueo_minutos', '15', 'Minutos de bloqueo de una cuenta'),
	('sig_meta_a_tiempo', '90', 'Meta de cumplimiento a tiempo del SIG, en %');
