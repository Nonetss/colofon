CREATE TABLE "ssh_credential" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"username" text NOT NULL,
	"kind" text NOT NULL,
	"public_key_fingerprint" text,
	"has_passphrase" boolean DEFAULT false NOT NULL,
	"ciphertext" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ssh_credential_share" (
	"credential_id" uuid,
	"organization_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ssh_credential_share_pkey" PRIMARY KEY("credential_id","organization_id")
);
--> statement-breakpoint
CREATE TABLE "ssh_server" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"host" text NOT NULL,
	"port" integer DEFAULT 22 NOT NULL,
	"host_key_fingerprint" text NOT NULL,
	"host_key_algorithm" text,
	"credential_id" uuid,
	"last_used_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ssh_server_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ssh_server_group_member" (
	"group_id" uuid,
	"server_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ssh_server_group_member_pkey" PRIMARY KEY("group_id","server_id")
);
--> statement-breakpoint
CREATE TABLE "ssh_server_group_share" (
	"group_id" uuid,
	"organization_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ssh_server_group_share_pkey" PRIMARY KEY("group_id","organization_id")
);
--> statement-breakpoint
CREATE TABLE "ssh_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"api_key_id" text,
	"server_id" uuid,
	"server_owner_id" text,
	"server_name" text NOT NULL,
	"command" text NOT NULL,
	"outcome" text NOT NULL,
	"exit_code" integer,
	"signal" text,
	"detail" text,
	"duration_ms" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ssh_credential_userId_name_idx" ON "ssh_credential" ("user_id","name");--> statement-breakpoint
CREATE INDEX "ssh_credential_share_organization_id_idx" ON "ssh_credential_share" ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ssh_server_userId_name_idx" ON "ssh_server" ("user_id","name");--> statement-breakpoint
CREATE INDEX "ssh_server_credential_id_idx" ON "ssh_server" ("credential_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ssh_server_group_userId_name_idx" ON "ssh_server_group" ("user_id","name");--> statement-breakpoint
CREATE INDEX "ssh_server_group_member_server_id_idx" ON "ssh_server_group_member" ("server_id");--> statement-breakpoint
CREATE INDEX "ssh_server_group_share_organization_id_idx" ON "ssh_server_group_share" ("organization_id");--> statement-breakpoint
CREATE INDEX "ssh_usage_userId_createdAt_idx" ON "ssh_usage" ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ssh_usage_serverOwnerId_createdAt_idx" ON "ssh_usage" ("server_owner_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ssh_usage_createdAt_idx" ON "ssh_usage" ("created_at");--> statement-breakpoint
ALTER TABLE "ssh_credential" ADD CONSTRAINT "ssh_credential_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ssh_credential_share" ADD CONSTRAINT "ssh_credential_share_credential_id_ssh_credential_id_fkey" FOREIGN KEY ("credential_id") REFERENCES "ssh_credential"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ssh_credential_share" ADD CONSTRAINT "ssh_credential_share_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ssh_server" ADD CONSTRAINT "ssh_server_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ssh_server" ADD CONSTRAINT "ssh_server_credential_id_ssh_credential_id_fkey" FOREIGN KEY ("credential_id") REFERENCES "ssh_credential"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ssh_server_group" ADD CONSTRAINT "ssh_server_group_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ssh_server_group_member" ADD CONSTRAINT "ssh_server_group_member_group_id_ssh_server_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "ssh_server_group"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ssh_server_group_member" ADD CONSTRAINT "ssh_server_group_member_server_id_ssh_server_id_fkey" FOREIGN KEY ("server_id") REFERENCES "ssh_server"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ssh_server_group_share" ADD CONSTRAINT "ssh_server_group_share_group_id_ssh_server_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "ssh_server_group"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ssh_server_group_share" ADD CONSTRAINT "ssh_server_group_share_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ssh_usage" ADD CONSTRAINT "ssh_usage_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;