CREATE TABLE "open_api_document" (
	"api_id" uuid PRIMARY KEY,
	"text" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "open_api" ALTER COLUMN "spec_url" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "open_api_document" ADD CONSTRAINT "open_api_document_api_id_open_api_id_fkey" FOREIGN KEY ("api_id") REFERENCES "open_api"("id") ON DELETE CASCADE;