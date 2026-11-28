ALTER TABLE "open_api" DROP CONSTRAINT "open_api_credential_id_open_api_credential_id_fkey";--> statement-breakpoint
DROP TABLE "open_api_credential_share";--> statement-breakpoint
DROP INDEX "open_api_credential_userId_name_idx";--> statement-breakpoint
DROP INDEX "open_api_credential_id_idx";--> statement-breakpoint
ALTER TABLE "open_api_credential" ADD COLUMN "api_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "open_api_credential" DROP COLUMN "name";--> statement-breakpoint
ALTER TABLE "open_api_credential" DROP COLUMN "description";--> statement-breakpoint
ALTER TABLE "open_api" DROP COLUMN "auth";--> statement-breakpoint
ALTER TABLE "open_api" DROP COLUMN "credential_id";--> statement-breakpoint
CREATE UNIQUE INDEX "open_api_credential_api_id_idx" ON "open_api_credential" ("api_id");--> statement-breakpoint
ALTER TABLE "open_api_credential" ADD CONSTRAINT "open_api_credential_api_id_open_api_id_fkey" FOREIGN KEY ("api_id") REFERENCES "open_api"("id") ON DELETE CASCADE;