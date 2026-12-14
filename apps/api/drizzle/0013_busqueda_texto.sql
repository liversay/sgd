-- Búsqueda por texto sin tildes ni mayúsculas y con índice (docs/04 §3.2, docs/13 fase 5).
-- pg_trgm y unaccent son extensiones «trusted»: las crea el dueño de la base (sgd_owner).
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;--> statement-breakpoint
-- unaccent() no es IMMUTABLE porque depende del diccionario de búsqueda vigente: fijarlo por
-- nombre calificado permite usarla en un índice. «Gestión», «GESTION» y «gestion» dan «gestion».
CREATE FUNCTION public.sgd_normalizar(texto text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  RETURN lower(public.unaccent('public.unaccent'::regdictionary, texto));--> statement-breakpoint
CREATE INDEX documento_numero_trgm_idx ON documento USING gin (public.sgd_normalizar(numero) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX documento_asunto_trgm_idx ON documento USING gin (public.sgd_normalizar(asunto) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX documento_descripcion_trgm_idx ON documento USING gin (public.sgd_normalizar(descripcion) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX documento_remitente_trgm_idx ON documento USING gin (public.sgd_normalizar(remitente) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX documento_destinatario_trgm_idx ON documento USING gin (public.sgd_normalizar(destinatario) gin_trgm_ops);
