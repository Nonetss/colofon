CREATE TABLE "notice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"sender_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"message" text NOT NULL,
	"whole_organization" boolean NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notice_recipient" (
	"notice_id" uuid,
	"user_id" text,
	"taken_at" timestamp,
	CONSTRAINT "notice_recipient_pkey" PRIMARY KEY("notice_id","user_id")
);
--> statement-breakpoint
CREATE INDEX "notice_senderId_createdAt_id_idx" ON "notice" ("sender_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notice_createdAt_idx" ON "notice" ("created_at");--> statement-breakpoint
CREATE INDEX "notice_recipient_userId_idx" ON "notice_recipient" ("user_id");--> statement-breakpoint
CREATE INDEX "notice_recipient_userId_untaken_idx" ON "notice_recipient" ("user_id") WHERE "taken_at" is null;--> statement-breakpoint
ALTER TABLE "notice" ADD CONSTRAINT "notice_sender_id_user_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notice" ADD CONSTRAINT "notice_organization_id_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notice_recipient" ADD CONSTRAINT "notice_recipient_notice_id_notice_id_fkey" FOREIGN KEY ("notice_id") REFERENCES "notice"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notice_recipient" ADD CONSTRAINT "notice_recipient_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;