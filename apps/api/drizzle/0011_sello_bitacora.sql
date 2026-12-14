CREATE TABLE "sello_bitacora" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"generado_en" timestamp with time zone NOT NULL,
	"ultimo_bitacora_id" bigint NOT NULL,
	"ultimo_hash" char(64) NOT NULL,
	"notificados" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notificacion" ADD COLUMN "sello_id" bigint;--> statement-breakpoint
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_sello_id_sello_bitacora_id_fk" FOREIGN KEY ("sello_id") REFERENCES "public"."sello_bitacora"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Solo inserción (BR-71, BR-75): ni cambiar ni borrar un sello, ni siquiera el dueño.
CREATE FUNCTION "sello_bitacora_solo_insercion"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'Los sellos de la bitácora son de solo inserción: % no está permitido', TG_OP
		USING ERRCODE = 'insufficient_privilege';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "sello_bitacora_solo_insercion" BEFORE UPDATE OR DELETE OR TRUNCATE ON "sello_bitacora"
	FOR EACH STATEMENT EXECUTE FUNCTION "sello_bitacora_solo_insercion"();--> statement-breakpoint
GRANT SELECT ON "sello_bitacora" TO sgd_app;--> statement-breakpoint
GRANT INSERT ON "sello_bitacora" TO sgd_app;--> statement-breakpoint
GRANT USAGE ON SEQUENCE "sello_bitacora_id_seq" TO sgd_app;
