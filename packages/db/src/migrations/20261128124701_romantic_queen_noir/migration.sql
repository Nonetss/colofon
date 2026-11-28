CREATE TABLE "mcp_server" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"command" text NOT NULL,
	"args" text[] NOT NULL,
	"env" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mcp_server_share" (
	"server_id" uuid,
	"organization_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_server_share_pkey" PRIMARY KEY("server_id","organization_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "mcp_server_userId_name_idx" ON "mcp_server" ("user_id","name");--> statement-breakpoint
CREATE INDEX "mcp_server_share_organization_id_idx" ON "mcp_server_share" ("organization_id");--> statement-breakpoint
ALTER TABLE "mcp_server" ADD CONSTRAINT "mcp_server_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mcp_server_share" ADD CONSTRAINT "mcp_server_share_server_id_mcp_server_id_fkey" FOREIGN KEY ("server_id") REFERENCES "mcp_server"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mcp_server_share" ADD CONSTRAINT "mcp_server_share_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;