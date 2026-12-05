ALTER TABLE "mailboxes" ADD COLUMN "signatures" text;--> statement-breakpoint
ALTER TABLE "mailboxes" ADD COLUMN "default_signature_id" text;--> statement-breakpoint
ALTER TABLE "mailboxes" ALTER COLUMN "use_all_domains" SET DEFAULT false;
