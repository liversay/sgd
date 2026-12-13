CREATE TABLE "bitacora" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ocurrido_en" timestamp with time zone NOT NULL,
	"usuario_id" uuid,
	"accion" varchar(50) NOT NULL,
	"entidad" varchar(50) NOT NULL,
	"entidad_id" varchar(64) NOT NULL,
	"documento_id" uuid,
	"antes" jsonb,
	"despues" jsonb,
	"ip" "inet",
	"user_agent" varchar(255),
	"hash_anterior" char(64) NOT NULL,
	"hash" char(64) NOT NULL,
	CONSTRAINT "bitacora_hash_anterior_unique" UNIQUE("hash_anterior")
);
--> statement-breakpoint
-- Solo inserción (BR-71, docs/06 §8.7): el trigger rechaza UPDATE, DELETE y TRUNCATE aunque los
-- intente el dueño. Es por sentencia: rechaza también los que no tocarían ninguna fila.
CREATE FUNCTION "bitacora_solo_insercion"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'La bitácora es de solo inserción: % no está permitido', TG_OP
		USING ERRCODE = 'insufficient_privilege';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "bitacora_solo_insercion" BEFORE UPDATE OR DELETE OR TRUNCATE ON "bitacora"
	FOR EACH STATEMENT EXECUTE FUNCTION "bitacora_solo_insercion"();--> statement-breakpoint
-- Privilegios de sgd_app (docs/06-seguridad-rbac.md §8.7), explícitos: leer, insertar sin el id
-- (uno elegido a mano chocaría después con la secuencia) y usar esa secuencia. Nada más.
GRANT SELECT ON "bitacora" TO sgd_app;--> statement-breakpoint
GRANT INSERT ("ocurrido_en", "usuario_id", "accion", "entidad", "entidad_id", "documento_id",
	"antes", "despues", "ip", "user_agent", "hash_anterior", "hash") ON "bitacora" TO sgd_app;--> statement-breakpoint
GRANT USAGE ON SEQUENCE "bitacora_id_seq" TO sgd_app;
