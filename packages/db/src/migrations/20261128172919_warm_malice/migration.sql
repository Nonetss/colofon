CREATE TABLE "open_api" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"spec_url" text NOT NULL,
	"base_url" text,
	"auth" text NOT NULL,
	"credential_id" uuid,
	"allow_write" boolean DEFAULT false NOT NULL,
	"document" jsonb NOT NULL,
	"title" text,
	"version" text,
	"server_url" text,
	"operation_count" integer DEFAULT 0 NOT NULL,
	"fetched_at" timestamp NOT NULL,
	"fetch_error" text,
	"fetch_error_at" timestamp,
	"last_used_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "open_api_credential" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"kind" text NOT NULL,
	"header_name" text,
	"param_name" text,
	"username" text,
	"ciphertext" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "open_api_credential_share" (
	"credential_id" uuid,
	"organization_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "open_api_credential_share_pkey" PRIMARY KEY("credential_id","organization_id")
);
--> statement-breakpoint
CREATE TABLE "open_api_share" (
	"api_id" uuid,
	"organization_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "open_api_share_pkey" PRIMARY KEY("api_id","organization_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "open_api_userId_name_idx" ON "open_api" ("user_id","name");--> statement-breakpoint
CREATE INDEX "open_api_credential_id_idx" ON "open_api" ("credential_id");--> statement-breakpoint
CREATE UNIQUE INDEX "open_api_credential_userId_name_idx" ON "open_api_credential" ("user_id","name");--> statement-breakpoint
CREATE INDEX "open_api_credential_share_organization_id_idx" ON "open_api_credential_share" ("organization_id");--> statement-breakpoint
CREATE INDEX "open_api_share_organization_id_idx" ON "open_api_share" ("organization_id");--> statement-breakpoint
ALTER TABLE "open_api" ADD CONSTRAINT "open_api_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "open_api" ADD CONSTRAINT "open_api_credential_id_open_api_credential_id_fkey" FOREIGN KEY ("credential_id") REFERENCES "open_api_credential"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "open_api_credential" ADD CONSTRAINT "open_api_credential_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "open_api_credential_share" ADD CONSTRAINT "open_api_credential_share_HM4NGsRgNzpd_fkey" FOREIGN KEY ("credential_id") REFERENCES "open_api_credential"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "open_api_credential_share" ADD CONSTRAINT "open_api_credential_share_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "open_api_share" ADD CONSTRAINT "open_api_share_api_id_open_api_id_fkey" FOREIGN KEY ("api_id") REFERENCES "open_api"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "open_api_share" ADD CONSTRAINT "open_api_share_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;