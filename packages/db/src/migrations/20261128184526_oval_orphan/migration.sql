ALTER TABLE "open_api" ADD COLUMN "read_tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "open_api_credential" ADD COLUMN "parts" jsonb;