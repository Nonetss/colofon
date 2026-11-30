ALTER TABLE "notice" ADD COLUMN "resource_kind" text;--> statement-breakpoint
ALTER TABLE "notice" ADD COLUMN "resource_id" uuid;--> statement-breakpoint
ALTER TABLE "notice" ADD COLUMN "resource_name" text;--> statement-breakpoint
ALTER TABLE "notice" ADD COLUMN "level" text DEFAULT 'info' NOT NULL;--> statement-breakpoint
ALTER TABLE "notice" ADD COLUMN "starts_at" timestamp;--> statement-breakpoint
ALTER TABLE "notice" ADD COLUMN "ends_at" timestamp;--> statement-breakpoint
ALTER TABLE "notice" ALTER COLUMN "organization_id" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "notice_resource_idx" ON "notice" ("resource_kind","resource_id");