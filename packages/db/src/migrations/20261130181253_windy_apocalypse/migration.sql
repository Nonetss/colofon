ALTER TABLE "notice" ADD COLUMN "kind" text DEFAULT 'notice' NOT NULL;--> statement-breakpoint
ALTER TABLE "notice" ADD COLUMN "refers_to_id" uuid;--> statement-breakpoint
ALTER TABLE "notice" ADD COLUMN "withdrawn_at" timestamp;--> statement-breakpoint
ALTER TABLE "notice" ADD CONSTRAINT "notice_refers_to_id_notice_id_fkey" FOREIGN KEY ("refers_to_id") REFERENCES "notice"("id") ON DELETE SET NULL;